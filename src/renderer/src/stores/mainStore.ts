import { AppSettings, Clip, Game } from '../../../generated/client'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export const useMainStore = defineStore('main', () => {
	const selectedGame = ref<Game | null>(null)
	const selectedClipId = ref('')
	const settings = ref<AppSettings | null>(null)
	const settingsDialogOpen = ref(false)
	const libraryTab = ref<'games' | 'folders'>('games')

	const clips = ref<Clip[]>([])
	const folders = ref<Game[]>([])

	const sortedClips = computed(() => {
		return [...clips.value].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
	})

	async function getSettings() {
		const response = await window.electron.ipcRenderer.invoke('getSettings')
		settings.value = response
	}

	// a clip id from another visit must not survive, or the same clip cannot be re-selected
	function selectGame(game: Game | null) {
		selectedGame.value = game
		selectedClipId.value = ''
		clips.value = []
	}

	async function addFolder() {
		const picked = (await window.electron.ipcRenderer.invoke('pickFolder', undefined, 'Add a folder of videos')) as
			string | null
		if (!picked) return null
		return (await window.electron.ipcRenderer.invoke('addFolder', picked)) as boolean
	}

	function startListeners() {
		window.electron.ipcRenderer.on('clipsList', (_, res: Clip[]) => {
			clips.value = res
		})
		window.electron.ipcRenderer.on('foldersList', (_, res: Game[]) => {
			folders.value = res
		})
		window.electron.ipcRenderer.send('foldersList')
	}

	return {
		selectedGame,
		selectedClipId,
		settings,
		settingsDialogOpen,
		libraryTab,
		clips,
		folders,
		addFolder,
		sortedClips,
		getSettings,
		selectGame,
		startListeners
	}
})
