import { 
  collection, 
  doc, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot,
  Timestamp,
  getDocs
} from 'firebase/firestore';
import { db } from '../firebase';
import { Note } from '../types';

export const noteService = {
  subscribeToNotes: (userId: string, callback: (notes: Note[]) => void) => {
    const q = query(
      collection(db, 'notes'),
      where('userId', '==', userId),
      orderBy('pinned', 'desc'),
      orderBy('date', 'desc')
    );

    return onSnapshot(q, (snapshot) => {
      const notes = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Note[];
      callback(notes);
    });
  },

  createNote: async (userId: string, note: Partial<Note>) => {
    const newNote = {
      ...note,
      userId,
      date: new Date().toISOString(),
      favorite: false,
      pinned: false,
      tags: [],
      version: 1,
    };
    return await addDoc(collection(db, 'notes'), newNote);
  },

  updateNote: async (noteId: string, updates: Partial<Note>) => {
    const docRef = doc(db, 'notes', noteId);
    return await updateDoc(docRef, {
      ...updates,
      lastSynced: new Date().toISOString(),
    });
  },

  deleteNote: async (noteId: string) => {
    return await deleteDoc(doc(db, 'notes', noteId));
  },

  getNotesForBackup: async (userId: string) => {
    const q = query(collection(db, 'notes'), where('userId', '==', userId));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Note[];
  }
};
