import fs from 'fs'
import log from 'electron-log'
import { getThumbsFolder } from './clipPaths'
import { readClipsFolderAndSave, readGamesFolderAndSave } from './fsOperations'
import { getAndSaveGamePosters } from './gamePosters'
import { mainWindow } from './mainWindow'
import { prisma } from './prisma'
import { getSettings } from './settings'

export async function gamesList() {
	const games = await prisma.game.findMany({ where: { folderPath: null, nOfClips: { gt: 0 } } })
	mainWindow!.webContents.send('gamesList', games)
	return games
}

// empty free folders are still listed, the user added them on purpose
export async function foldersList() {
	const folders = await prisma.game.findMany({ where: { folderPath: { not: null } } })
	mainWindow!.webContents.send('foldersList', folders)
	return folders
}

export async function addFolder(folderPath: string) {
	try {
		const existing = await prisma.game.findUnique({ where: { name: folderPath } })
		if (!existing) {
			await prisma.game.create({ data: { name: folderPath, folderPath } })
		}

		await readClipsFolderAndSave(folderPath)
		await foldersList()
		return true
	} catch (error) {
		log.error(error)
		return false
	}
}

// forgets the folder only, the videos stay on disk
export async function removeFolder(folderPath: string) {
	try {
		const folder = await prisma.game.findUnique({ where: { name: folderPath } })
		if (!folder?.folderPath) return false

		const thumbsFolder = await getThumbsFolder(folder)
		await prisma.clip.deleteMany({ where: { gameName: folder.name } })
		await prisma.game.delete({ where: { name: folder.name } })
		if (thumbsFolder) fs.rmSync(thumbsFolder, { recursive: true, force: true })

		await foldersList()
		return true
	} catch (error) {
		log.error(error)
		return false
	}
}

export async function clipsList(gameName: string) {
	const clips = await prisma.clip.findMany({ where: { gameName } })
	mainWindow!.webContents.send('clipsList', clips)
	return clips
}

export async function getCountOfClipsSinceLastUpdate() {
	const settings = await prisma.appSettings.findFirst()
	if (!settings) return 0

	const lastUpdate = settings.lastGameDBUpdate
	const clips = await prisma.clip.count({ where: { timestamp: { gte: lastUpdate } } })
	mainWindow!.webContents.send('clipsSinceLastUpdate', clips)
	return clips
}

export async function buildGameDB(fromScratch = false) {
	if (fromScratch) {
		await prisma.clip.deleteMany({ where: { game: { folderPath: null } } })
		await prisma.game.deleteMany({ where: { folderPath: null } })
	}

	await readGamesFolderAndSave()

	const games = await prisma.game.findMany()
	for (const [index, game] of games.entries()) {
		await readClipsFolderAndSave(game.name)

		mainWindow!.webContents.send('progress', {
			action: `Building (${index}/${games.length})...`,
			percentage: Math.round((index / games.length) * 100)
		})
	}

	mainWindow!.webContents.send('progress', {
		action: 'Game DB Built!',
		percentage: 100
	})

	await prisma.appSettings.update({
		where: { id: 1 },
		data: { lastGameDBUpdate: new Date() }
	})

	getCountOfClipsSinceLastUpdate()
	getSettings()
	gamesList()
	foldersList()
	await getAndSaveGamePosters()

	return true
}
