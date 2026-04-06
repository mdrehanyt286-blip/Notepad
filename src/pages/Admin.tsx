import React, { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { Navigate } from 'react-router-dom';
import { 
  Users, 
  StickyNote, 
  Database, 
  ShieldAlert,
  Trash2,
  Search,
  MoreVertical,
  ArrowUpRight,
  TrendingUp,
  Check
} from 'lucide-react';
import { collection, getDocs, deleteDoc, doc, query, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { UserProfile, Note } from '../types';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';

export default function Admin() {
  const { profile } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [stats, setStats] = useState({
    userCount: 0,
    noteCount: 0,
    storageUsed: '12.4 MB'
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (profile?.isAdmin) {
      fetchAdminData();
    }
  }, [profile]);

  const fetchAdminData = async () => {
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      const notesSnap = await getDocs(collection(db, 'notes'));
      
      const usersList = usersSnap.docs.map(doc => doc.data() as UserProfile);
      setUsers(usersList);
      setStats({
        userCount: usersSnap.size,
        noteCount: notesSnap.size,
        storageUsed: `${(notesSnap.size * 0.1).toFixed(1)} MB`
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const deleteUser = async (uid: string) => {
    if (confirm('Are you sure you want to delete this user? This action is irreversible.')) {
      await deleteDoc(doc(db, 'users', uid));
      fetchAdminData();
    }
  };

  if (!profile?.isAdmin) return <Navigate to="/" />;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-800">Admin Panel</h1>
          <p className="text-slate-500 mt-1">Monitor system performance and manage users</p>
        </div>
        <button 
          onClick={fetchAdminData}
          className="p-2 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-all"
        >
          <TrendingUp className="w-5 h-5 text-indigo-600" />
        </button>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { label: 'Total Users', value: stats.userCount, icon: Users, color: 'bg-blue-500' },
          { label: 'Total Notes', value: stats.noteCount, icon: StickyNote, color: 'bg-indigo-500' },
          { label: 'Storage Used', value: stats.storageUsed, icon: Database, color: 'bg-emerald-500' },
        ].map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
            className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm"
          >
            <div className="flex items-center justify-between mb-4">
              <div className={cn("w-12 h-12 rounded-2xl flex items-center justify-center text-white", stat.color)}>
                <stat.icon className="w-6 h-6" />
              </div>
              <span className="text-emerald-500 text-xs font-bold bg-emerald-50 px-2 py-1 rounded-lg flex items-center gap-1">
                <ArrowUpRight className="w-3 h-3" /> +12%
              </span>
            </div>
            <h3 className="text-slate-500 text-sm font-medium">{stat.label}</h3>
            <p className="text-3xl font-bold text-slate-800 mt-1">{stat.value}</p>
          </motion.div>
        ))}
      </div>

      {/* User Management Table */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-50 flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-800">User Management</h2>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search users..."
              className="pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider font-bold">
              <tr>
                <th className="px-6 py-4">User</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">GitHub linked</th>
                <th className="px-6 py-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {users.map((user) => (
                <tr key={user.uid} className="hover:bg-slate-50/50 transition-all">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 overflow-hidden">
                        {user.profileImage ? (
                          <img src={user.profileImage} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Users className="w-5 h-5" />
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="font-bold text-slate-800">{user.name}</div>
                        <div className="text-xs text-slate-400">{user.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="px-2 py-1 bg-emerald-50 text-emerald-600 text-[10px] font-bold rounded-lg uppercase">Active</span>
                  </td>
                  <td className="px-6 py-4">
                    {user.githubToken ? (
                      <span className="text-emerald-500 flex items-center gap-1 text-sm">
                        <Check className="w-4 h-4" /> Yes
                      </span>
                    ) : (
                      <span className="text-slate-300 text-sm">No</span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => deleteUser(user.uid)}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all">
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
