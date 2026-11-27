import path from 'path'
import { prisma } from './prisma'
import fs from 'fs'
import { mainWindow } from './mainWindow'
import { clipsList } from './gamesList'
import { writeFilePaths } from 'electron-clipboard-ex'
import log from 'electron-log'
import { getClipsFolder, getThumbsFolder } from './clipPaths'

import ffmpeg from 'fluent-ffmpeg'
import ffmpegPath from 'ffmpeg-static'
import ffprobeBinary from '@ffprobe-installer/ffprobe'

if (ffmpegPath !== null) {
	ffmpeg.setFfmpegPath(ffmpegPath.replace('app.asar', 'app.asar.unpacked'))
	ffmpeg.setFfprobePath(ffprobeBinary.path.replace('app.asar', 'app.asar.unpacked'))
}

// the player may still hold the file for a moment after playback stops (mostly on Windows)
async function unlinkWithRetry(filePath: string, attempts = 5, delayMs = 200) {
	for (let attempt = 1; ; attempt++) {
		try {
			await fs.promises.unlink(filePath)
			return
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code
			const locked = code === 'EBUSY' || code === 'EPERM'
			if (!locked || attempt >= attempts) throw error
			await new Promise((resolve) => setTimeout(resolve, delayMs))
		}
	}
}

function deleteThumbnail(thumbsFolder: string, filename: string) {
	const thumbPath = path.join(thumbsFolder, filename + '.jpg')
	if (fs.existsSync(thumbPath)) {
		fs.unlinkSync(thumbPath)
	}
}

interface ClipCutData {
	startTime: number
	endTime: number
	removeOriginal: boolean
	customName: string
	pasteToClipboard: boolean
}

export async function cutClip(clipId: string, reqData: ClipCutData) {
	try {
		const clip = await prisma.clip.findUnique({ where: { id: clipId }, include: { game: true } })
		if (!clip) return false

		const clipsFolder = await getClipsFolder(clip.game)
		const thumbsFolder = await getThumbsFolder(clip.game)
		if (!clipsFolder || !thumbsFolder) return false

		const oldClipPath = path.join(clipsFolder, clip.filename)
		const newClipPath = path.join(clipsFolder, reqData.customName)
		const duration = reqData.endTime - reqData.startTime

		return new Promise((resolve) => {
			ffmpeg(oldClipPath)
				.setStartTime(reqData.startTime)
				.videoCodec('copy')
				.audioCodec('copy')
				.setDuration(duration)
				.output(newClipPath)
				.on('start', () => {
					mainWindow!.webContents.send('progress', {
						action: 'Saving...',
						percentage: 0
					})
				})
				.on('end', async () => {
					try {
						mainWindow!.webContents.send('progress', {
							action: 'File Saved!',
							percentage: 100
						})

						if (reqData.removeOriginal) {
							await unlinkWithRetry(oldClipPath)
							deleteThumbnail(thumbsFolder, clip.filename)
							await prisma.clip.delete({ where: { id: clipId } })
						}

						const { size } = fs.statSync(newClipPath)
						const sizeMB = (size / (1024 * 1024)).toFixed(2)

						await prisma.clip.create({
							data: {
								filename: reqData.customName,
								size: +sizeMB,
								timestamp: clip.timestamp,
								cut: true,
								game: { connect: { name: clip.gameName } }
							}
						})

						if (reqData.pasteToClipboard) {
							writeFilePaths([newClipPath])
						}

						resolve(true)
						clipsList(clip.gameName)
					} catch (error) {
						log.error(error)
						resolve(false)
					}
				})
				.on('progress', (progress) => {
					const time = parseInt(progress.timemark.replace(/:/g, ''))
					const percentage = (time / duration) * 100

					mainWindow!.webContents.send('progress', {
						action: 'Saving...',
						percentage
					})
				})
				.on('error', (err) => {
					log.error(err)
					resolve(false)
				})
				.run()
		})
	} catch (error) {
		log.error(error)
		return false
	}
}

export async function deleteClip(clipId: string) {
	try {
		const clip = await prisma.clip.findUnique({ where: { id: clipId }, include: { game: true } })
		if (!clip) return

		const clipsFolder = await getClipsFolder(clip.game)
		const thumbsFolder = await getThumbsFolder(clip.game)
		if (!clipsFolder || !thumbsFolder) return

		await unlinkWithRetry(path.join(clipsFolder, clip.filename))
		deleteThumbnail(thumbsFolder, clip.filename)

		await prisma.clip.delete({ where: { id: clipId } })
		clipsList(clip.gameName)
		return true
	} catch (error) {
		log.error(error)
		return false
	}
}

export async function getClipsThumbnail(clipIds: string[]) {
	try {
		const clips = await prisma.clip.findMany({ where: { id: { in: clipIds } }, include: { game: true } })
		if (!clips || clips.length === 0) return

		// Get the thumbnail of each clip through ffmpeg
		const thumbnailsGenerated = await Promise.all(
			clips.map(async (clip) => {
				const clipsFolder = await getClipsFolder(clip.game)
				const thumbsFolder = await getThumbsFolder(clip.game)
				if (!clipsFolder || !thumbsFolder) return false

				const clipPath = path.join(clipsFolder, clip.filename)
				const thumbnailPath = path.join(thumbsFolder, clip.filename + '.jpg')

				if (!fs.existsSync(thumbsFolder)) {
					fs.mkdirSync(thumbsFolder, { recursive: true })
				}

				if (fs.existsSync(thumbnailPath)) {
					return true
				}

				return new Promise((resolve) => {
					ffmpeg(clipPath)
						.screenshots({
							count: 1,
							filename: clip.filename + '.jpg',
							folder: thumbsFolder,
							size: '320x180'
						})
						.outputOptions('-q:v 2')
						.on('end', () => {
							resolve(true)
						})
						.on('error', () => {
							resolve(false)
						})
				})
			})
		)

		const allThumbnailsGenerated = thumbnailsGenerated.every((result) => result === true)
		mainWindow!.webContents.send('getThumbnails', allThumbnailsGenerated)
		return allThumbnailsGenerated
	} catch (error) {
		log.error(error)
		return []
	}
}
