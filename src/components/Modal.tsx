import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, CheckCircle, Info, XCircle } from 'lucide-react';
import { cn } from '../lib/utils';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  type?: 'danger' | 'info' | 'success' | 'warning';
  showCancel?: boolean;
  showFooter?: boolean;
  children?: React.ReactNode;
}

export default function Modal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'OK',
  cancelText = 'Cancel',
  type = 'info',
  showCancel = true,
  showFooter = true,
  children
}: ModalProps) {
  const icons = {
    danger: <XCircle className="w-6 h-6 text-red-600" />,
    warning: <AlertCircle className="w-6 h-6 text-orange-600" />,
    success: <CheckCircle className="w-6 h-6 text-green-600" />,
    info: <Info className="w-6 h-6 text-indigo-600" />
  };

  const colors = {
    danger: "bg-red-600 hover:bg-red-700 shadow-red-100",
    warning: "bg-orange-600 hover:bg-orange-700 shadow-orange-100",
    success: "bg-green-600 hover:bg-green-700 shadow-green-100",
    info: "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100"
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                {icons[type]}
                <h3 className="text-lg font-bold text-slate-900">{title}</h3>
              </div>
              {message && (
                <p className="text-slate-600 text-sm leading-relaxed mb-4">
                  {message}
                </p>
              )}
              {children}
              {showFooter && (
                <div className="flex gap-3 mt-6">
                  {showCancel && (
                    <button 
                      onClick={onClose}
                      className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-sm hover:bg-slate-200 transition-colors"
                    >
                      {cancelText}
                    </button>
                  )}
                  <button 
                    onClick={() => {
                      if (onConfirm) onConfirm();
                      onClose();
                    }}
                    className={cn(
                      "flex-1 py-3 text-white rounded-xl font-bold text-sm transition-all shadow-lg",
                      colors[type]
                    )}
                  >
                    {confirmText}
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
