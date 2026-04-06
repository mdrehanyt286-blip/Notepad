import React, { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { noteService } from '../services/noteService';
import { Note } from '../types';
import { 
  Search, 
  Plus, 
  LayoutGrid, 
  List as ListIcon, 
  Filter,
  Star,
  Pin,
  Clock,
  ChevronRight,
  MoreVertical,
  Trash2,
  Edit3,
  StickyNote,
  Lock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { Link, useNavigate } from 'react-router-dom';
import { cn } from '../lib/utils';

export default function Dashboard() {
  const { user } = useAuth();
  const [notes, setNotes] = useState<Note[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filter, setFilter] = useState<'all' | 'favorites' | 'pinned'>('all');
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      const unsubscribe = noteService.subscribeToNotes(user.uid, (data) => {
        setNotes(data);
      });
      return unsubscribe;
    }
  }, [user]);

  const filteredNotes = notes.filter(note => {
    const matchesSearch = note.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         note.content.toLowerCase().includes(searchQuery.toLowerCase());
    if (filter === 'favorites') return matchesSearch && note.favorite;
    if (filter === 'pinned') return matchesSearch && note.pinned;
    return matchesSearch;
  });

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (confirm('Are you sure you want to delete this note?')) {
      await noteService.deleteNote(id);
    }
  };

  const toggleFavorite = async (e: React.MouseEvent, note: Note) => {
    e.preventDefault();
    e.stopPropagation();
    await noteService.updateNote(note.id, { favorite: !note.favorite });
  };

  const togglePin = async (e: React.MouseEvent, note: Note) => {
    e.preventDefault();
    e.stopPropagation();
    await noteService.updateNote(note.id, { pinned: !note.pinned });
  };

  return (
    <div className="space-y-8 pb-20">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-800">My Notes</h1>
          <p className="text-slate-500 mt-1">Manage and organize your Telugu notes</p>
        </div>
        <Link 
          to="/new"
          className="bg-indigo-600 text-white px-6 py-3 rounded-2xl font-semibold shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all flex items-center justify-center gap-2"
        >
          <Plus className="w-5 h-5" />
          Create Note
        </Link>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
          <input
            type="text"
            placeholder="Search notes in Telugu or English..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all shadow-sm"
          />
        </div>
        <div className="flex items-center gap-2 bg-white p-1 rounded-2xl border border-slate-200 shadow-sm">
          <button 
            onClick={() => setViewMode('grid')}
            className={cn("p-2 rounded-xl transition-all", viewMode === 'grid' ? "bg-indigo-50 text-indigo-600" : "text-slate-400")}
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
          <button 
            onClick={() => setViewMode('list')}
            className={cn("p-2 rounded-xl transition-all", viewMode === 'list' ? "bg-indigo-50 text-indigo-600" : "text-slate-400")}
          >
            <ListIcon className="w-5 h-5" />
          </button>
        </div>
        <select 
          value={filter}
          onChange={(e) => setFilter(e.target.value as any)}
          className="bg-white border border-slate-200 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
        >
          <option value="all">All Notes</option>
          <option value="favorites">Favorites</option>
          <option value="pinned">Pinned</option>
        </select>
      </div>

      {/* Notes Grid/List */}
      <AnimatePresence mode="popLayout">
        {filteredNotes.length > 0 ? (
          <motion.div 
            layout
            className={cn(
              "grid gap-6",
              viewMode === 'grid' ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-1"
            )}
          >
            {filteredNotes.map((note) => (
              <motion.div
                key={note.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                whileHover={{ y: -4 }}
                className={cn(
                  "group relative bg-white rounded-3xl border border-slate-100 p-6 shadow-sm hover:shadow-xl transition-all duration-300",
                  note.pinned && "border-indigo-200 bg-indigo-50/30"
                )}
              >
                <Link to={`/edit/${note.id}`} className="block">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-800 line-clamp-1 telugu-text">
                          {note.title || 'Untitled Note'}
                        </h3>
                        {note.isLocked && <Lock className="w-4 h-4 text-indigo-600" />}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-xs text-slate-400">
                        <Clock className="w-3 h-3" />
                        {format(new Date(note.date), 'MMM dd, yyyy')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button 
                        onClick={(e) => togglePin(e, note)}
                        className={cn("p-1.5 rounded-lg transition-all", note.pinned ? "text-indigo-600 bg-indigo-100" : "text-slate-300 hover:bg-slate-100")}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={(e) => toggleFavorite(e, note)}
                        className={cn("p-1.5 rounded-lg transition-all", note.favorite ? "text-amber-500 bg-amber-100" : "text-slate-300 hover:bg-slate-100")}
                      >
                        <Star className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  
                  {note.isLocked ? (
                    <div className="bg-slate-50 rounded-2xl p-4 mb-4 flex flex-col items-center justify-center gap-2 border border-slate-100">
                      <Lock className="w-6 h-6 text-slate-300" />
                      <p className="text-xs text-slate-400 font-medium">Content Locked</p>
                    </div>
                  ) : (
                    <div 
                      className="text-slate-600 text-sm line-clamp-4 telugu-text mb-4 prose prose-slate max-w-none"
                      dangerouslySetInnerHTML={{ __html: note.content }}
                    />
                  )}

                  <div className="flex items-center justify-between pt-4 border-t border-slate-50">
                    <div className="flex gap-1">
                      {note.tags?.map(tag => (
                        <span key={tag} className="px-2 py-0.5 bg-slate-100 text-slate-500 text-[10px] rounded-full">
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button 
                        onClick={(e) => handleDelete(e, note.id)}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <div className="p-2 text-indigo-600 bg-indigo-50 rounded-xl">
                        <ChevronRight className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))}
          </motion.div>
        ) : (
          <div className="text-center py-20 bg-white rounded-3xl border border-dashed border-slate-200">
            <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <StickyNote className="text-slate-300 w-10 h-10" />
            </div>
            <h3 className="text-xl font-bold text-slate-800">No notes found</h3>
            <p className="text-slate-500 mt-2">Start your journey by creating your first Telugu note</p>
            <Link 
              to="/new"
              className="mt-6 inline-flex items-center gap-2 text-indigo-600 font-semibold hover:underline"
            >
              <Plus className="w-5 h-5" />
              Create your first note
            </Link>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Action Button (Mobile) */}
      <Link 
        to="/new"
        className="md:hidden fixed bottom-20 right-6 w-14 h-14 bg-indigo-600 text-white rounded-full shadow-2xl flex items-center justify-center z-[40] active:scale-95 transition-transform"
      >
        <Plus className="w-8 h-8" />
      </Link>
    </div>
  );
}
