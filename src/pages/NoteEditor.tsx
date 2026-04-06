import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { noteService } from '../services/noteService';
import { Note } from '../types';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import { format } from 'date-fns';
import { 
  ArrowLeft, 
  Save, 
  Mic, 
  MicOff, 
  Share2, 
  Download, 
  History,
  Lock,
  Unlock,
  Loader2,
  Check,
  Tag as TagIcon,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import { cn } from '../lib/utils';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

export default function NoteEditor() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [note, setNote] = useState<Partial<Note>>({
    title: '',
    content: '',
    tags: [],
    pinned: false,
    favorite: false,
    isLocked: false,
  });
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [mode, setMode] = useState<'unlock' | 'set'>('unlock');
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (id && user) {
      const fetchNote = async () => {
        const docRef = doc(db, 'notes', id);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as Note;
          if (data.userId !== user.uid) {
            navigate('/');
            return;
          }
          setNote(data);
          if (data.isLocked) {
            setIsUnlocked(false);
          } else {
            setIsUnlocked(true);
          }
        }
        setLoading(false);
      };
      fetchNote();
    } else if (!id) {
      setIsUnlocked(true);
    }
  }, [id, user]);

  // Auto-save logic
  useEffect(() => {
    const timer = setTimeout(() => {
      if (id && !loading && !saving) {
        handleSave();
      }
    }, 3000);
    return () => clearTimeout(timer);
  }, [note.title, note.content]);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      if (id) {
        await noteService.updateNote(id, note);
      } else {
        const res = await noteService.createNote(user.uid, note);
        navigate(`/edit/${res.id}`, { replace: true });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const startListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech recognition not supported in this browser.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'te-IN'; // Telugu
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (event: any) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      if (finalTranscript) {
        setNote(prev => ({
          ...prev,
          content: prev.content + ' ' + finalTranscript
        }));
      }
    };

    recognition.start();
    recognitionRef.current = recognition;
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    // Note: Standard jsPDF doesn't support Telugu fonts out of the box.
    // For a real app, we'd need to embed a Telugu font file.
    // For now, we'll use a placeholder message.
    doc.text(note.title || 'Untitled Note', 10, 10);
    const plainText = note.content?.replace(/<[^>]*>/g, '') || '';
    doc.text(plainText, 10, 20);
    doc.save(`${note.title || 'note'}.pdf`);
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && tagInput.trim()) {
      if (!note.tags?.includes(tagInput.trim())) {
        setNote(prev => ({
          ...prev,
          tags: [...(prev.tags || []), tagInput.trim()]
        }));
      }
      setTagInput('');
    }
  };

  const removeTag = (tagToRemove: string) => {
    setNote(prev => ({
      ...prev,
      tags: prev.tags?.filter(t => t !== tagToRemove)
    }));
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');

    if (mode === 'unlock') {
      if (pinInput === note.pin) {
        setIsUnlocked(true);
        setShowPinModal(false);
        setPinInput('');
      } else {
        setPinError('Incorrect PIN. Please try again.');
      }
    } else {
      if (pinInput.length < 4) {
        setPinError('PIN must be at least 4 digits.');
        return;
      }
      const updatedNote = { ...note, isLocked: true, pin: pinInput };
      setNote(updatedNote);
      if (id) {
        await noteService.updateNote(id, updatedNote);
      }
      setShowPinModal(false);
      setPinInput('');
      setIsUnlocked(true);
    }
  };

  const toggleLock = () => {
    if (note.isLocked) {
      // Unlock permanently
      const updatedNote = { ...note, isLocked: false, pin: '' };
      setNote(updatedNote);
      if (id) noteService.updateNote(id, updatedNote);
      setIsUnlocked(true);
    } else {
      setMode('set');
      setShowPinModal(true);
    }
  };

  if (loading) return (
    <div className="h-screen flex items-center justify-center">
      <Loader2 className="animate-spin w-10 h-10 text-indigo-600" />
    </div>
  );

  return (
    <div className="space-y-6 pb-20">
      {/* PIN Modal */}
      <AnimatePresence>
        {showPinModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => mode === 'unlock' ? navigate('/') : setShowPinModal(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-sm bg-white rounded-3xl p-8 shadow-2xl"
            >
              <div className="text-center mb-6">
                <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Lock className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-slate-800">
                  {mode === 'unlock' ? 'Enter PIN' : 'Set Note PIN'}
                </h3>
                <p className="text-slate-500 text-sm mt-1">
                  {mode === 'unlock' ? 'This note is protected' : 'Choose a PIN to lock this note'}
                </p>
              </div>

              <form onSubmit={handlePinSubmit} className="space-y-4">
                <input
                  type="password"
                  autoFocus
                  placeholder="Enter PIN"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl text-center text-3xl tracking-[1em] outline-none focus:ring-2 focus:ring-indigo-500"
                  maxLength={6}
                />
                {pinError && <p className="text-red-500 text-sm text-center">{pinError}</p>}
                <button
                  type="submit"
                  className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-indigo-700 transition-all"
                >
                  {mode === 'unlock' ? 'Unlock Note' : 'Set PIN & Lock'}
                </button>
                <button
                  type="button"
                  onClick={() => mode === 'unlock' ? navigate('/') : setShowPinModal(false)}
                  className="w-full py-2 text-slate-400 text-sm hover:text-slate-600"
                >
                  Cancel
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex items-center justify-between">
        <button 
          onClick={() => navigate('/')}
          className="p-2 hover:bg-white rounded-xl transition-all text-slate-500"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 mr-4 text-slate-400 text-sm">
            {saving ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
            ) : (
              <><Check className="w-4 h-4" /> Saved</>
            )}
          </div>
          <button 
            onClick={handleSave}
            className="p-2 bg-indigo-600 text-white rounded-xl shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all"
            title="Save Note"
          >
            <Save className="w-5 h-5" />
          </button>
          <button 
            onClick={exportToPDF}
            className="p-2 bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-50 transition-all"
            title="Export to PDF"
          >
            <Download className="w-5 h-5" />
          </button>
          <button 
            className="p-2 bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-50 transition-all"
            title="Share"
          >
            <Share2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-50">
          <input
            type="text"
            placeholder="Note Title (తెలుగులో శీర్షిక)"
            value={note.title}
            onChange={(e) => setNote(prev => ({ ...prev, title: e.target.value }))}
            className="w-full text-2xl font-bold text-slate-800 outline-none telugu-text placeholder:text-slate-300"
          />
          
          <div className="flex flex-wrap items-center gap-2 mt-4">
            <div className="flex items-center gap-2 text-slate-400 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-100">
              <TagIcon className="w-4 h-4" />
              <input
                type="text"
                placeholder="Add tags..."
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleAddTag}
                className="bg-transparent outline-none text-sm w-24"
              />
            </div>
            {note.tags?.map(tag => (
              <span key={tag} className="flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-indigo-600 text-sm rounded-xl font-medium">
                {tag}
                <button onClick={() => removeTag(tag)} className="hover:text-indigo-800">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="relative">
          {note.isLocked && !isUnlocked ? (
            <div className="h-[400px] flex flex-col items-center justify-center bg-slate-50/50 backdrop-blur-sm rounded-b-3xl">
              <div className="w-20 h-20 bg-white rounded-3xl shadow-xl flex items-center justify-center mb-4">
                <Lock className="w-10 h-10 text-indigo-600" />
              </div>
              <h3 className="text-xl font-bold text-slate-800">Note is Locked</h3>
              <p className="text-slate-500 mt-2 mb-6">Enter your PIN to view the content</p>
              <button
                onClick={() => {
                  setMode('unlock');
                  setShowPinModal(true);
                }}
                className="px-8 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all"
              >
                Unlock Now
              </button>
            </div>
          ) : (
            <>
              <ReactQuill
                theme="snow"
                value={note.content}
                onChange={(val) => setNote(prev => ({ ...prev, content: val }))}
                modules={{
                  toolbar: [
                    [{ 'header': [1, 2, false] }],
                    ['bold', 'italic', 'underline', 'strike'],
                    [{ 'color': [] }, { 'background': [] }],
                    [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                    ['clean']
                  ],
                }}
                className="telugu-text"
              />
              
              {/* Voice to Text Button */}
              <button
                onClick={isListening ? stopListening : startListening}
                className={cn(
                  "absolute bottom-6 right-6 w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-all z-10",
                  isListening ? "bg-red-500 animate-pulse text-white" : "bg-indigo-600 text-white hover:bg-indigo-700"
                )}
                title={isListening ? "Stop Listening" : "Voice to Telugu Text"}
              >
                {isListening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-400 px-2">
        <div className="flex items-center gap-4">
          <button className="flex items-center gap-1 hover:text-slate-600 transition-all">
            <History className="w-4 h-4" />
            History
          </button>
          <button 
            onClick={toggleLock}
            className="flex items-center gap-1 hover:text-slate-600 transition-all"
          >
            {note.isLocked ? <Lock className="w-4 h-4 text-indigo-600" /> : <Unlock className="w-4 h-4" />}
            {note.isLocked ? 'Locked' : 'Lock Note'}
          </button>
        </div>
        <div>
          Last edited: {note.date ? format(new Date(note.date), 'MMM dd, HH:mm') : 'Just now'}
        </div>
      </div>
    </div>
  );
}
