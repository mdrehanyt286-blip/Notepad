import { Note } from '../types';

export const githubService = {
  backupNotes: async (token: string, repo: string, notes: Note[]) => {
    const content = JSON.stringify(notes, null, 2);
    const fileName = `notes_backup_${new Date().toISOString().split('T')[0]}.json`;
    const path = `backups/${fileName}`;

    try {
      // Check if file exists to get its SHA
      const getFileResponse = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
        headers: {
          'Authorization': `token ${token}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });

      let sha: string | undefined;
      if (getFileResponse.ok) {
        const fileData = await getFileResponse.json();
        sha = fileData.sha;
      }

      const response = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
        method: 'PUT',
        headers: {
          'Authorization': `token ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: `Auto-backup: ${new Date().toLocaleString()}`,
          content: btoa(unescape(encodeURIComponent(content))),
          sha: sha
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to backup to GitHub');
      }

      return await response.json();
    } catch (error) {
      console.error('GitHub Backup Error:', error);
      throw error;
    }
  },

  listBackups: async (token: string, repo: string) => {
    const response = await fetch(`https://api.github.com/repos/${repo}/contents/backups`, {
      headers: {
        'Authorization': `token ${token}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (!response.ok) return [];
    return await response.json();
  },

  restoreFromBackup: async (token: string, repo: string, path: string) => {
    const response = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
      headers: {
        'Authorization': `token ${token}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (!response.ok) throw new Error('Failed to fetch backup');
    const data = await response.json();
    const content = decodeURIComponent(escape(atob(data.content)));
    return JSON.parse(content) as Note[];
  }
};
