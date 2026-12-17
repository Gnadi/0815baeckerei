import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'
import { EMULATOR_HOST, firebaseApp, MIT_EMULATOR } from './firebase'

// Storage für Logos und die Fotos der Beiträge, nur in der Verwaltung (wird mit ihr nachgeladen).
let speicher: FirebaseStorage | null = null

export function firebaseStorage(): FirebaseStorage {
  if (!speicher) {
    speicher = getStorage(firebaseApp())
    if (MIT_EMULATOR) connectStorageEmulator(speicher, EMULATOR_HOST, 9199)
  }
  return speicher
}

export { deleteObject, getBlob, getDownloadURL, getMetadata, listAll, ref, uploadBytes } from 'firebase/storage'
