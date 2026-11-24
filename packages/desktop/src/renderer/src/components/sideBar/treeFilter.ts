import type { TreeFileNode, TreeFolderNode } from './types'

const normalized = (text: string): string => text.trim().toLowerCase()

/** A folder stays visible when it matches itself or any descendant file does. */
const folderHasMatch = (folder: TreeFolderNode, needle: string): boolean => {
  if (folder.name.toLowerCase().includes(needle)) return true
  return folder.folders.some(child => folderHasMatch(child, needle))
    || folder.files.some(file => file.name.toLowerCase().includes(needle))
}

export const filterFolders = (folders: TreeFolderNode[], filterText: string): TreeFolderNode[] => {
  const needle = normalized(filterText)
  if (!needle) return folders
  return folders.filter(folder => folderHasMatch(folder, needle))
}

export const filterFiles = (files: TreeFileNode[], filterText: string): TreeFileNode[] => {
  const needle = normalized(filterText)
  if (!needle) return files
  return files.filter(file => file.name.toLowerCase().includes(needle))
}
