"use server";
import * as library from "@/lib/document-library-mutations";

export async function createDocumentFolder(data: FormData) {
  return library.createDocumentFolder(data);
}

export async function uploadDocument(data: FormData) {
  return library.uploadDocument(data);
}

export async function removeDocument(id: number, version: string) {
  return library.removeDocument(id, version);
}

export async function restoreDocument(id: number, version: string) {
  return library.restoreDocument(id, version);
}

export async function folderDestinations(key: string, parent: number | null) {
  return library.folderDestinations(key, parent);
}

export async function moveLibraryDocument(id: number, version: string, data: FormData) {
  return library.moveLibraryDocument(id, version, data);
}

export async function renameDocument(id: number, version: string, base: string) {
  return library.renameDocument(id, version, base);
}

export async function copyDocument(id: number, data: FormData) {
  return library.copyDocument(id, data);
}
