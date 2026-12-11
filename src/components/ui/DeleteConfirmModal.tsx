import { Fragment } from 'react';
import { createPortal } from 'react-dom';
import { Transition, TransitionChild } from '@headlessui/react';
import { Trash2, AlertTriangle, X } from 'lucide-react';

interface DeleteConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    description: string;
    warningText?: string;
    confirmText?: string;
    cancelText?: string;
    loading?: boolean;
}

export default function DeleteConfirmModal({
    isOpen,
    onClose,
    onConfirm,
    title,
    description,
    warningText,
    confirmText = "Ya, hapus permanen",
    cancelText = "Tidak, batalkan",
    loading = false
}: DeleteConfirmModalProps) {
    return createPortal(
        <Transition show={isOpen} as={Fragment}>
            <div
                role="alertdialog"
                aria-modal="true"
                className="fixed inset-0 z-[60] flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
            >
                <TransitionChild
                    as={Fragment}
                    enter="transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="transition-opacity duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div
                        aria-hidden="true"
                        className="modal-scrim fixed inset-0 bg-slate-950/35 backdrop-blur-md"
                        onClick={() => {
                            if (!loading) onClose();
                        }}
                    />
                </TransitionChild>

                <TransitionChild
                    as={Fragment}
                    enter="transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"
                    enterFrom="opacity-0 scale-[0.95] motion-reduce:scale-100"
                    enterTo="opacity-100 scale-100"
                    leave="transition-[opacity,transform] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-[150ms]"
                    leaveFrom="opacity-100 scale-100"
                    leaveTo="opacity-0 scale-[0.97] motion-reduce:scale-100"
                >
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md relative z-10 overflow-hidden border border-gray-100">
                {/* Header */}
                <div className="flex justify-between items-center p-4 border-b border-gray-100">
                    <h3 className="text-lg font-semibold text-gray-900">
                        {title}
                    </h3>
                    <button
                        onClick={onClose}
                        className="text-gray-400 hover:text-gray-500 transition-colors p-1 hover:bg-gray-100 rounded-lg"
                        disabled={loading}
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6">
                    <p className="text-gray-600 mb-6 text-center text-base">
                        {description}
                    </p>

                    {/* Warning Box */}
                    {warningText && (
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6 flex items-start gap-3">
                            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                                <h4 className="text-sm font-semibold text-amber-800 mb-1">Peringatan</h4>
                                <p className="text-sm text-amber-700 leading-relaxed">
                                    {warningText}
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex gap-3 justify-center">
                        <button
                            onClick={onClose}
                            disabled={loading}
                            className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-medium transition-colors disabled:opacity-50"
                        >
                            {cancelText}
                        </button>
                        <button
                            onClick={onConfirm}
                            disabled={loading}
                            className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium flex items-center gap-2 transition-colors disabled:opacity-50 shadow-sm"
                        >
                            {loading ? (
                                <span>Memproses...</span>
                            ) : (
                                <>
                                    <Trash2 className="h-4 w-4" />
                                    {confirmText}
                                </>
                            )}
                        </button>
                    </div>
                </div>
                    </div>
                </TransitionChild>
            </div>
        </Transition>,
        document.body
    );
}
