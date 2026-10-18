import path from 'path'
import { createHash } from 'crypto'
import { app } from 'electron'
import { prisma } from './prisma'

interface GameLocation {
	name: string
	folderPath: string | null
}

export async function getClipsFolder(game: GameLocation) {
	if (game.folderPath) return game.folderPath

	const settings = await prisma.appSettings.findFirst()
	if (!settings) return null
	return path.join(settings.gameFolder, game.name)
}

// free folders keep thumbs in app data so Glipper does not write into the user's own folders;
// one sub folder per free folder, because two folders can hold files with the same name
export async function getThumbsFolder(game: GameLocation) {
	if (game.folderPath) {
		const folderId = createHash('sha1').update(game.folderPath).digest('hex').slice(0, 16)
		return path.join(app.getPath('userData'), 'thumbs', folderId)
	}

	const settings = await prisma.appSettings.findFirst()
	if (!settings) return null
	return path.join(settings.gameFolder, 'thumbs')
}

export async function getThumbsFolderByName(gameName: string) {
	const game = await prisma.game.findUnique({ where: { name: gameName } })
	if (!game) return null
	return getThumbsFolder(game)
}
