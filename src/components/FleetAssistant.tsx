import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Type, FunctionDeclaration } from "@google/genai";
import { collection, query, where, getDocs, addDoc, updateDoc, doc, serverTimestamp, setDoc, Timestamp, orderBy, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { Driver, DriverApplication, UserProfile } from '../types';
import { MessageSquare, Send, Loader2, X, Bot, ShieldCheck, AlertCircle, CheckCircle, Info, UserPlus, Calendar, Activity, ChevronRight, Clock } from 'lucide-react';
import { cn, handleFirestoreError, OperationType } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { format, addDays, isBefore, isAfter, subDays, parseISO } from 'date-fns';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const modelId = "gemini-3-flash-preview";

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  table?: any[];
}

export default function FleetAssistant({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: 'Hello! I am your Fleet Management Specialist. How can I help you manage your Drivers today?' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleQuota = () => setIsQuotaExceeded(true);
    window.addEventListener('firestore-quota-exceeded', handleQuota);
    return () => window.removeEventListener('firestore-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const findDriver = async (identifier: string) => {
    // Try UID/Email first
    const q1 = query(collection(db, 'drivers'), where('email', '==', identifier));
    const snap1 = await getDocs(q1);
    if (!snap1.empty) return { id: snap1.docs[0].id, ...snap1.docs[0].data() } as any;

    // Try Name
    const q2 = query(collection(db, 'drivers'), where('name', '==', identifier));
    const snap2 = await getDocs(q2);
    if (!snap2.empty) return { id: snap2.docs[0].id, ...snap2.docs[0].data() } as any;

    // Try Name (case insensitive - partial)
    const all = await getDocs(collection(db, 'drivers'));
    const found = all.docs.find(d => d.data().name.toLowerCase() === identifier.toLowerCase());
    if (found) return { id: found.id, ...found.data() } as any;

    return null;
  };

  const enrollDriver = async (args: any) => {
    if (isQuotaExceeded) return { error: "Daily write quota exceeded. Cannot register new drivers." };
    const { name, email, phone, joiningDate, expiryDate, status } = args;
    
    // Check if already exists
    const existing = await findDriver(name);
    if (existing) return { error: `Driver with name "${name}" already exists.` };

    const jDate = joiningDate ? Timestamp.fromDate(parseISO(joiningDate)) : serverTimestamp();
    const eDate = expiryDate ? Timestamp.fromDate(parseISO(expiryDate)) : null;
    const activeStatus = (status?.toLowerCase() === 'start' || status?.toLowerCase() === 'active') ? 'active' : 'inactive';

    try {
      // Create Driver Doc
      const driverRef = await addDoc(collection(db, 'drivers'), {
        name,
        phone: phone || 'N/A',
        status: activeStatus,
        joiningDate: jDate,
        expiryDate: eDate,
        email: email || ''
      });

      // Create dummy application for expiry tracking if dates provided
      if (eDate) {
        await addDoc(collection(db, 'driverApplications'), {
          uid: driverRef.id,
          driverName: name,
          phoneNumber: phone || 'N/A',
          email: email || '',
          status: 'approved',
          expiryDate: eDate,
          createdAt: serverTimestamp(),
          approvedAt: serverTimestamp(),
          vehiclePlate: 'N/A',
          vehicleType: 'N/A',
          vehicleCapacity: 0,
          experience: 'Enrolled via Assistant'
        });
      }

      return {
        success: true,
        driver: {
          name,
          joiningDate: joiningDate || format(new Date(), 'yyyy-MM-dd'),
          expiryDate: expiryDate || 'None',
          status: activeStatus
        }
      };
    } catch (e) {
      return { error: `Failed to enroll: ${e}` };
    }
  };

  const updateDriverDates = async (args: any) => {
    if (isQuotaExceeded) return { error: "Daily write quota exceeded. Cannot update records." };
    const { identifier, joiningDate, expiryDate } = args;
    const driver = await findDriver(identifier);
    if (!driver) return { error: `Driver "${identifier}" not found.` };

    const updates: any = {};
    if (joiningDate) updates.joiningDate = Timestamp.fromDate(parseISO(joiningDate));
    if (expiryDate) updates.expiryDate = Timestamp.fromDate(parseISO(expiryDate));

    try {
      await updateDoc(doc(db, 'drivers', driver.id), updates);
      
      // Update app record too
      const q = query(collection(db, 'driverApplications'), where('uid', '==', driver.id));
      const snap = await getDocs(q);
      snap.forEach(async (d) => {
        const appUpdates: any = {};
        if (expiryDate) appUpdates.expiryDate = Timestamp.fromDate(parseISO(expiryDate));
        await updateDoc(doc(db, 'driverApplications', d.id), appUpdates);
      });

      return {
        success: true,
        driver: {
          name: driver.name,
          joiningDate: joiningDate || (driver.joiningDate ? format(driver.joiningDate.toDate(), 'yyyy-MM-dd') : 'N/A'),
          expiryDate: expiryDate || (driver.expiryDate ? format(driver.expiryDate.toDate(), 'yyyy-MM-dd') : 'N/A'),
          status: driver.status
        }
      };
    } catch (e) {
      return { error: `Update failed: ${e}` };
    }
  };

  const updateDriverStatus = async (args: any) => {
    if (isQuotaExceeded) return { error: "Daily write quota exceeded. Cannot update status." };
    const { identifier, status, reason } = args;
    const driver = await findDriver(identifier);
    if (!driver) return { error: `Driver "${identifier}" not found.` };

    const activeStatus = (status?.toLowerCase() === 'start' || status?.toLowerCase() === 'active') ? 'active' : 'inactive';

    try {
      await updateDoc(doc(db, 'drivers', driver.id), {
        status: activeStatus,
        deactivationReason: reason || null
      });

      return {
        success: true,
        driver: {
          name: driver.name,
          joiningDate: driver.joiningDate ? format(driver.joiningDate.toDate(), 'yyyy-MM-dd') : 'N/A',
          expiryDate: driver.expiryDate ? format(driver.expiryDate.toDate(), 'yyyy-MM-dd') : 'N/A',
          status: activeStatus,
          action: activeStatus === 'active' ? 'Started' : `Stopped${reason ? ` (${reason})` : ''}`
        }
      };
    } catch (e) {
      return { error: `Status update failed: ${e}` };
    }
  };

  const checkDriverSchedule = async (args: any) => {
    const { identifier, date } = args;
    const driver = await findDriver(identifier);
    if (!driver) return { error: `Driver "${identifier}" not found.` };

    const targetDate = date || format(new Date(), 'yyyy-MM-dd');
    
    try {
      const q = query(
        collection(db, 'registrations'),
        where('driverId', '==', driver.id),
        where('travelDate', '==', targetDate)
      );
      const snap = await getDocs(q);
      
      const schedule = snap.docs.map(doc => {
        const data = doc.data();
        return {
          passenger: data.fullName,
          pickup: data.pickupPoint,
          destination: data.destination,
          time: data.pickupTime || 'Not Set',
          status: data.status
        };
      });

      return {
        success: true,
        driver: driver.name,
        date: targetDate,
        schedule: schedule.length > 0 ? schedule : "No assignments found for this date."
      };
    } catch (e) {
      return { error: `Failed to check schedule: ${e}` };
    }
  };

  const tools: FunctionDeclaration[] = [
    {
      name: "enrollDriver",
      description: "Registers a new Driver into the fleet system.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "Full name of the driver" },
          email: { type: Type.STRING, description: "Email address (optional)" },
          phone: { type: Type.STRING, description: "Contact phone number" },
          joiningDate: { type: Type.STRING, description: "Joining date in YYYY-MM-DD format" },
          expiryDate: { type: Type.STRING, description: "Expiry date (license/permit) in YYYY-MM-DD format" },
          status: { type: Type.STRING, description: "Initial status: 'Start' or 'Stop'" }
        },
        required: ["name"]
      }
    },
    {
      name: "updateDriverDates",
      description: "Updates joining or expiry dates for an existing driver.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          identifier: { type: Type.STRING, description: "Name or ID of the driver" },
          joiningDate: { type: Type.STRING, description: "New joining date in YYYY-MM-DD" },
          expiryDate: { type: Type.STRING, description: "New expiry date in YYYY-MM-DD" }
        },
        required: ["identifier"]
      }
    },
    {
      name: "updateDriverStatus",
      description: "Controls operational status (toggling between 'Start' and 'Stop').",
      parameters: {
        type: Type.OBJECT,
        properties: {
          identifier: { type: Type.STRING, description: "Name or ID of the driver" },
          status: { type: Type.STRING, description: "'Start' or 'Stop'" },
          reason: { type: Type.STRING, description: "Mandatory if status is 'Stop' (e.g., document lapse, maintenance)" }
        },
        required: ["identifier", "status"]
      }
    },
    {
      name: "checkDriverSchedule",
      description: "Retrieves the assignment schedule for a driver on a specific date.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          identifier: { type: Type.STRING, description: "Name or ID of the driver" },
          date: { type: Type.STRING, description: "Date to check in YYYY-MM-DD (defaults to today)" }
        },
        required: ["identifier"]
      }
    }
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
    setIsLoading(true);

    try {
      const chatResponse = await ai.models.generateContent({
        model: modelId,
        contents: [
          ...messages.map(m => ({ role: m.role, parts: [{ text: m.content }] })),
          { role: 'user', parts: [{ text: userMsg + `\n\nCurrent Local Time: ${new Date().toISOString()}` }] }
        ],
        config: {
          systemInstruction: `You are a Fleet Management Specialist. Your primary role is to manage Driver profiles and operational status updates with precision.
Operational Guidelines:
1. Terminology: Use "Driver" for all records.
2. Validation: Flag Expiry Dates in the past or within 30 days.
3. Clarity: If status is 'Stop', you MUST ask for a reason if not provided.
4. Response: Summarize updates in a clean table format in your final response.
5. Use tools to perform actions on the database.
6. When checking schedules, if HIB (SLB HIB base) is mentioned, pay extra attention to matching passenger tickets.`,
          tools: [{ functionDeclarations: tools }],
          toolConfig: { includeServerSideToolInvocations: true }
        }
      });

      let finalContent = chatResponse.text || "";
      const tableData: any[] = [];

      const functionCalls = chatResponse.functionCalls;
      if (functionCalls) {
        for (const call of functionCalls) {
          let result;
          if (call.name === "enrollDriver") result = await enrollDriver(call.args);
          if (call.name === "updateDriverDates") result = await updateDriverDates(call.args);
          if (call.name === "updateDriverStatus") result = await updateDriverStatus(call.args);
          if (call.name === "checkDriverSchedule") result = await checkDriverSchedule(call.args);

          if (result && result.driver && !call.name.includes("Schedule")) {
            tableData.push(result.driver);
          }
          if (result && result.schedule) {
            finalContent += `\n\nSchedule for ${result.driver} on ${result.date}:\n${JSON.stringify(result.schedule, null, 2)}`;
          }
          if (result && result.error) {
            finalContent += `\n\nError: ${result.error}`;
          }
        }
      }

      setMessages(prev => [...prev, { role: 'assistant', content: finalContent, table: tableData.length > 0 ? tableData : undefined }]);
    } catch (err) {
      console.error("AI Assistant Error:", err);
      setMessages(prev => [...prev, { role: 'system', content: "Sorry, I encountered an error processing your request." }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-2xl z-[100] border-l border-slate-200 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="p-6 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-500 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-black text-lg tracking-tight">Fleet Specialist</h2>
            <div className="flex items-center gap-1.5 opacity-80">
              <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse" />
              <span className="text-sm font-bold uppercase tracking-widest italic">Operational Assistance</span>
            </div>
          </div>
        </div>
        <button onClick={onClose} className="p-3 hover:bg-white/10 rounded-2xl transition-colors">
          <X className="w-6 h-6" />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-8 space-y-10 bg-slate-50/50">
        <AnimatePresence>
          {messages.map((m, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn(
                "flex flex-col gap-4",
                m.role === 'user' ? "items-end" : "items-start"
              )}
            >
              <div className={cn(
                "max-w-[90%] p-5 rounded-2xl text-sm lg:text-base leading-relaxed shadow-sm border",
                m.role === 'user' 
                  ? "bg-indigo-600 text-white border-indigo-500 rounded-tr-none" 
                  : m.role === 'system' 
                    ? "bg-red-50 text-red-600 border-red-100 rounded-tl-none italic"
                    : "bg-white text-slate-700 border-slate-200 rounded-tl-none"
              )}>
                {m.content}
                
                {m.table && (
                  <div className="mt-4 border border-slate-100 rounded-xl overflow-hidden bg-white shadow-inner">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-100 italic text-slate-400">
                        <tr>
                          <th className="px-4 py-3 uppercase tracking-wider">Driver/ID</th>
                          <th className="px-4 py-3 uppercase tracking-wider">Joining</th>
                          <th className="px-4 py-3 uppercase tracking-wider">Expiry</th>
                          <th className="px-4 py-3 uppercase tracking-wider">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.table.map((row, idx) => {
                          const expiryDate = row.expiryDate !== 'None' ? parseISO(row.expiryDate) : null;
                          const isExpiring = expiryDate && isBefore(expiryDate, addDays(new Date(), 30));
                          const isExpired = expiryDate && isBefore(expiryDate, new Date());

                          return (
                            <tr key={idx} className="border-b border-slate-50 last:border-0 hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-3 font-black text-slate-900">{row.name}</td>
                              <td className="px-4 py-3 text-slate-500 font-mono">{row.joiningDate}</td>
                              <td className="px-4 py-3 font-mono">
                                <span className={cn(
                                  isExpired ? "text-red-600 font-bold" : isExpiring ? "text-amber-600 font-bold" : "text-slate-500"
                                )}>
                                  {row.expiryDate}
                                  {isExpired && <AlertCircle className="w-3 h-3 inline ml-1" />}
                                  {isExpiring && !isExpired && <Clock className="w-3 h-3 inline ml-1" />}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <span className={cn(
                                  "px-2 py-0.5 rounded-full font-black uppercase text-[10px] tracking-widest",
                                  row.status === 'active' ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                                )}>
                                  {row.status}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              
              {m.role === 'assistant' && !m.table && i === messages.length - 1 && (
                <div className="flex items-center gap-4 px-2">
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                    <Info className="w-3 h-3" /> Ready for command
                  </div>
                </div>
              )}
            </motion.div>
          ))}
          {isLoading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex items-center gap-2 text-slate-400 px-4"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] animate-pulse">Processing...</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Input */}
      <div className="p-6 bg-white border-t border-slate-100">
        <form onSubmit={handleSubmit} className="flex items-center gap-3">
          <div className="flex-1 relative group">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g., Enroll John Doe, joining today..."
              className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-4 pl-5 pr-12 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all group-hover:bg-white group-hover:border-slate-300 shadow-inner"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-indigo-600 text-white rounded-xl flex items-center justify-center hover:bg-slate-900 transition-all disabled:opacity-30 shadow-lg shadow-indigo-200"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </form>
        <p className="mt-4 text-[9px] text-slate-400 text-center font-bold uppercase tracking-[0.1em]">
          Automated Driver Lifecycle Management
        </p>
      </div>
    </div>
  );
}
