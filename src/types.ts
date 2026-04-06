export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  profileImage?: string;
  githubToken?: string;
  githubRepo?: string;
  lastBackup?: string;
  isAdmin?: boolean;
}

export interface Note {
  id: string;
  userId: string;
  title: string;
  content: string;
  date: string;
  favorite: boolean;
  pinned: boolean;
  tags: string[];
  color?: string;
  version?: number;
  lastSynced?: string;
  isLocked?: boolean;
  pin?: string;
}

export interface NoteHistory {
  id: string;
  noteId: string;
  content: string;
  timestamp: string;
}
