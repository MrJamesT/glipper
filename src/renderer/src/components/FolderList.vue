<template>
	<EmptyState
		v-if="mainStore.folders.length === 0"
		icon="pi pi-folder"
		title="No folders yet"
		description="Add any folder of videos to trim them here. Removing a folder later does not delete its videos."
	>
		<Button label="Add folder" icon="pi pi-plus" @click="emit('add')" />
	</EmptyState>

	<ul v-else class="flex flex-col gap-1">
		<li v-for="folder in sortedFolders" :key="folder.name" class="group flex items-center gap-2">
			<button
				type="button"
				class="flex min-w-0 flex-1 items-center gap-4 rounded-lg px-3 py-3 text-left transition hover:bg-white/5 focus:outline-none focus-visible:bg-white/5"
				@click="mainStore.selectGame(folder)"
			>
				<i class="pi pi-folder text-xl text-zinc-400 group-hover:text-primary-400" />
				<div class="min-w-0 flex-1">
					<div class="truncate font-semibold">{{ folderName(folder.folderPath!) }}</div>
					<div class="truncate text-xs text-zinc-400">{{ folder.folderPath }}</div>
				</div>
				<span class="shrink-0 text-sm text-zinc-400">
					{{
						folder.nOfClips > 0
							? `${pluralClips(folder.nOfClips)}, ${formatSize(folder.size)}`
							: 'No videos'
					}}
				</span>
			</button>
			<Button
				v-tooltip.left="'Remove from Glipper. Your files stay on disk.'"
				icon="pi pi-times"
				text
				rounded
				severity="secondary"
				aria-label="Remove folder"
				@click="removeFolder(folder.name)"
			/>
		</li>
	</ul>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Button from 'primevue/button'
import { useToast } from 'primevue/usetoast'
import EmptyState from './EmptyState.vue'
import { folderName, formatSize, pluralClips } from '../utils/format'
import { useMainStore } from '@renderer/stores/mainStore'

const emit = defineEmits<{ add: [] }>()
const mainStore = useMainStore()
const toast = useToast()

const sortedFolders = computed(() =>
	[...mainStore.folders].sort((a, b) => folderName(a.folderPath!).localeCompare(folderName(b.folderPath!)))
)

const removeFolder = async (name: string) => {
	const removed = (await window.electron.ipcRenderer.invoke('removeFolder', name)) as boolean
	if (!removed) toast.add({ severity: 'error', summary: 'Could not remove the folder', life: 3000 })
}
</script>
