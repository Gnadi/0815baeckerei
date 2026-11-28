import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore/lite'
import { EMULATOR_HOST, firebaseApp, MIT_EMULATOR } from './firebase'

// Firestore Lite: nur Einzelabrufe ohne Echtzeit, dafür ein Bruchteil der Größe.
// Der Bestellzettel braucht nur zwei Dokumente pro Aufruf.
let db: Firestore | null = null

export function firestore(): Firestore {
  if (!db) {
    db = getFirestore(firebaseApp())
    if (MIT_EMULATOR) connectFirestoreEmulator(db, EMULATOR_HOST, 8080)
  }
  return db
}

export { addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore/lite'
