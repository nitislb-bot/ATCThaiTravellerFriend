import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Loader2, RotateCcw, Search } from 'lucide-react';
import { cn } from '../lib/utils';

interface LanguageOption {
  code: string;
  nativeName: string;
  englishName: string;
  shortCode: string;
}

const PRIMARY_APP_LANGUAGES: LanguageOption[] = [
  {
    code: 'th',
    nativeName: 'ไทย + English (ค่าเริ่มต้นเดิม)',
    englishName: 'Original App Default (Both Thai & English)',
    shortCode: 'TH/EN',
  },
  {
    code: 'en',
    nativeName: 'ภาษาอังกฤษทั้งหมด (All English)',
    englishName: 'English Only (Translate entire app to English)',
    shortCode: 'EN',
  },
];

const INTERNATIONAL_LANGUAGES: LanguageOption[] = [
  { code: 'zh-CN', nativeName: '中文 (简体)', englishName: 'Chinese (Simplified)', shortCode: 'ZH' },
  { code: 'zh-TW', nativeName: '中文 (繁體)', englishName: 'Chinese (Traditional)', shortCode: 'TW' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', shortCode: 'JA' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', shortCode: 'KO' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', shortCode: 'FR' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', shortCode: 'DE' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', shortCode: 'ES' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', shortCode: 'AR' },
  { code: 'ms', nativeName: 'Bahasa Melayu', englishName: 'Malay', shortCode: 'MS' },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', shortCode: 'ID' },
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', shortCode: 'VI' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', shortCode: 'RU' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', shortCode: 'HI' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', shortCode: 'PT' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', shortCode: 'IT' },
  { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', shortCode: 'NL' },
];

const STORAGE_KEY = 'atc_google_translate_lang';
const GT_SCRIPT_ID = 'google-translate-element-script';

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement?: new (
          options: {
            pageLanguage: string;
            includedLanguages?: string;
            autoDisplay?: boolean;
          },
          elementId: string
        ) => unknown;
      };
    };
  }
}

function readGoogTransCookie(): string | null {
  try {
    const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
    if (!match) return null;
    const decoded = decodeURIComponent(match[1]);
    const parts = decoded.split('/');
    const target = parts[parts.length - 1];
    return target || null;
  } catch {
    return null;
  }
}

function writeGoogTransCookie(langCode: string) {
  try {
    const host = window.location.hostname;
    if (!langCode || langCode === 'th') {
      document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
      if (host) {
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=${host}`;
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=.${host}`;
      }
      return;
    }
    const val = `/th/${langCode}`;
    document.cookie = `googtrans=${val}; path=/`;
    if (host && host !== 'localhost') {
      document.cookie = `googtrans=${val}; path=/; domain=${host}`;
    }
  } catch {
    // Ignore cookie access errors in restricted environments
  }
}

export default function GoogleTranslateSwitcher() {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLang, setSelectedLang] = useState<string>(() => {
    const fromCookie = readGoogTransCookie();
    if (fromCookie && fromCookie !== 'th') return fromCookie;
    try {
      return window.localStorage.getItem(STORAGE_KEY) || 'th';
    } catch {
      return 'th';
    }
  });
  const [extraLanguages, setExtraLanguages] = useState<LanguageOption[]>([]);
  const [isScriptReady, setIsScriptReady] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [scriptError, setScriptError] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const syncComboOptions = () => {
    const combo = document.querySelector<HTMLSelectElement>('#google_translate_element select.goog-te-combo');
    if (!combo || combo.options.length <= 1) return false;

    const popularCodes = new Set(
      [...PRIMARY_APP_LANGUAGES, ...INTERNATIONAL_LANGUAGES].map((l) => l.code)
    );
    const discovered: LanguageOption[] = [];
    for (let i = 0; i < combo.options.length; i++) {
      const opt = combo.options[i];
      if (!opt.value || popularCodes.has(opt.value)) continue;
      discovered.push({
        code: opt.value,
        nativeName: opt.text || opt.value,
        englishName: opt.text || opt.value,
        shortCode: opt.value.slice(0, 2).toUpperCase(),
      });
    }
    if (discovered.length > 0) {
      setExtraLanguages(discovered);
    }
    setIsScriptReady(true);
    setScriptError(false);
    return true;
  };

  const loadGoogleTranslateScript = () => {
    if (typeof window === 'undefined') return;
    setScriptError(false);

    window.googleTranslateElementInit = () => {
      try {
        const container = document.getElementById('google_translate_element');
        if (!container) return;
        if (container.childElementCount === 0 && window.google?.translate?.TranslateElement) {
          new window.google.translate.TranslateElement(
            {
              pageLanguage: 'th',
              autoDisplay: false,
            },
            'google_translate_element'
          );
        }
        window.setTimeout(() => {
          syncComboOptions();
        }, 250);
      } catch (err) {
        console.warn('Google Translate init warning:', err);
      }
    };

    if (window.google?.translate?.TranslateElement) {
      window.googleTranslateElementInit();
      return;
    }

    const existing = document.getElementById(GT_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      return;
    }

    const script = document.createElement('script');
    script.id = GT_SCRIPT_ID;
    script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    script.async = true;
    script.onerror = () => {
      setScriptError(true);
      setIsApplying(false);
    };
    document.body.appendChild(script);
  };

  useEffect(() => {
    loadGoogleTranslateScript();

    const readinessCheck = window.setInterval(() => {
      if (syncComboOptions()) {
        window.clearInterval(readinessCheck);
      }
    }, 400);

    const stopChecking = window.setTimeout(() => {
      window.clearInterval(readinessCheck);
    }, 10000);

    return () => {
      window.clearInterval(readinessCheck);
      window.clearTimeout(stopChecking);
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const triggerGoogleComboChange = (langCode: string, attempt = 0) => {
    const combo = document.querySelector<HTMLSelectElement>('#google_translate_element select.goog-te-combo');
    if (combo && combo.options.length > 1) {
      syncComboOptions();
      if (langCode === 'th') {
        const isDomTranslated =
          document.documentElement.classList.contains('translated-ltr') ||
          document.documentElement.classList.contains('translated-rtl') ||
          (combo.value !== '' && combo.value !== 'th');
        if (isDomTranslated) {
          window.location.reload();
        }
        setIsApplying(false);
        return;
      }

      combo.value = langCode;
      combo.dispatchEvent(new Event('change', { bubbles: true }));
      setIsApplying(false);
      return;
    }

    if (attempt < 20) {
      pollTimerRef.current = window.setTimeout(() => {
        triggerGoogleComboChange(langCode, attempt + 1);
      }, 200);
    } else {
      setIsApplying(false);
      if (langCode === 'th') {
        window.location.reload();
      } else {
        setScriptError(true);
      }
    }
  };

  const handleSelectLanguage = (langCode: string) => {
    setSelectedLang(langCode);
    setIsOpen(false);
    setSearchQuery('');
    setIsApplying(true);

    try {
      window.localStorage.setItem(STORAGE_KEY, langCode);
    } catch {
      // Ignore storage errors
    }

    writeGoogTransCookie(langCode);

    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    loadGoogleTranslateScript();
    triggerGoogleComboChange(langCode, 0);
  };

  const allInternationalLanguages = useMemo(
    () => [...INTERNATIONAL_LANGUAGES, ...extraLanguages],
    [extraLanguages]
  );

  const allLanguages = useMemo(
    () => [...PRIMARY_APP_LANGUAGES, ...allInternationalLanguages],
    [allInternationalLanguages]
  );

  const currentLangObj = useMemo(
    () => allLanguages.find((l) => l.code === selectedLang) || PRIMARY_APP_LANGUAGES[0],
    [allLanguages, selectedLang]
  );

  const filteredPrimaryLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return PRIMARY_APP_LANGUAGES;
    return PRIMARY_APP_LANGUAGES.filter(
      (lang) =>
        lang.nativeName.toLowerCase().includes(q) ||
        lang.englishName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q) ||
        lang.shortCode.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const filteredInternationalLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allInternationalLanguages;
    return allInternationalLanguages.filter(
      (lang) =>
        lang.nativeName.toLowerCase().includes(q) ||
        lang.englishName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [allInternationalLanguages, searchQuery]);

  return (
    <div ref={containerRef} className="relative notranslate" translate="no">
      {/* Off-screen Google Translate Widget Mount */}
      <div
        id="google_translate_element"
        className="fixed -left-[9999px] top-0 w-px h-px overflow-hidden opacity-0 pointer-events-none"
        aria-hidden="true"
      />

      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          syncComboOptions();
        }}
        className={cn(
          'flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-xs font-bold transition-all whitespace-nowrap',
          selectedLang !== 'th'
            ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 shadow-sm'
            : 'bg-white/90 text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-indigo-200'
        )}
        title="เปลี่ยนภาษานานาชาติ (Google Translate)"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        {isApplying ? (
          <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
        ) : (
          <Globe className="w-4 h-4 text-indigo-600 shrink-0" />
        )}
        <span className="font-black tracking-wide">{currentLangObj.shortCode}</span>
        <span className="hidden lg:inline text-[11px] font-semibold text-slate-500 max-w-[110px] truncate">
          {selectedLang === 'th'
            ? 'ไทย + EN'
            : selectedLang === 'en'
            ? 'English Only'
            : currentLangObj.nativeName}
        </span>
        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 text-slate-400 transition-transform shrink-0',
            isOpen && 'rotate-180'
          )}
        />
      </button>

      {isOpen && (
        <div className="fixed inset-x-3 top-[4.5rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 z-[90] overflow-hidden">
          <div className="p-3 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-black flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 shrink-0" />
                International Language
              </p>
              <p className="text-[10px] text-indigo-100 truncate">
                Powered by Google Translate ({allLanguages.length} languages)
              </p>
            </div>
            {selectedLang !== 'th' && (
              <button
                type="button"
                onClick={() => handleSelectLanguage('th')}
                className="px-2 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-[10px] font-black flex items-center gap-1 shrink-0 transition-colors"
                title="กลับเป็นภาษาเริ่มต้นเดิมของแอป (ไทย + English)"
              >
                <RotateCcw className="w-3 h-3" />
                ไทย + EN
              </button>
            )}
          </div>

          {/* Search box */}
          <div className="p-2.5 border-b border-slate-100 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search language (EN, 中文, 日本語, العربية...)"
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {scriptError && (
              <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center justify-between gap-2">
                <span>ไม่สามารถเชื่อมต่อ Google Translate ได้</span>
                <button
                  type="button"
                  onClick={() => {
                    loadGoogleTranslateScript();
                    triggerGoogleComboChange(selectedLang, 0);
                  }}
                  className="font-black text-indigo-700 underline shrink-0"
                >
                  ลองใหม่
                </button>
              </div>
            )}
            {!isScriptReady && !scriptError && (
              <p className="mt-1.5 px-1 text-[10px] text-slate-400">
                กำลังเตรียมรายการภาษาทั้งหมดจาก Google Translate...
              </p>
            )}
          </div>

          <div
            className="max-h-[55vh] sm:max-h-80 overflow-y-auto thin-scrollbar p-2 space-y-2"
            role="listbox"
          >
            {filteredPrimaryLanguages.length > 0 && (
              <div className="space-y-1.5">
                <p className="px-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  ตัวเลือกภาษาหลัก (2 รูปแบบ)
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {filteredPrimaryLanguages.map((lang) => {
                    const active = selectedLang === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => handleSelectLanguage(lang.code)}
                        className={cn(
                          'w-full px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-all',
                          active
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-300 shadow-sm'
                            : 'bg-slate-50/70 hover:bg-slate-100 text-slate-700 border-slate-200'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={cn(
                              'min-w-[2.5rem] px-1.5 h-7 rounded-lg text-[10px] font-black flex items-center justify-center shrink-0 border',
                              active
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-700 border-slate-200'
                            )}
                          >
                            {lang.shortCode}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-black truncate">{lang.nativeName}</p>
                            <p className="text-[10px] text-slate-500 truncate">{lang.englishName}</p>
                          </div>
                        </div>
                        {active && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredInternationalLanguages.length > 0 && (
              <div className={cn('space-y-0.5', filteredPrimaryLanguages.length > 0 && 'pt-2 border-t border-slate-100')}>
                <p className="px-1.5 pb-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  ภาษานานาชาติอื่นๆ (Google Translate)
                </p>
                {filteredInternationalLanguages.map((lang) => {
                  const active = selectedLang === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => handleSelectLanguage(lang.code)}
                      className={cn(
                        'w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors',
                        active
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'hover:bg-slate-50 text-slate-700'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'w-7 h-7 rounded-lg text-[10px] font-black flex items-center justify-center shrink-0 border',
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          )}
                        >
                          {lang.shortCode}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{lang.nativeName}</p>
                          {lang.englishName !== lang.nativeName && (
                            <p className="text-[10px] text-slate-400 truncate">{lang.englishName}</p>
                          )}
                        </div>
                      </div>
                      {active && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredPrimaryLanguages.length === 0 && filteredInternationalLanguages.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-400">
                ไม่พบภาษาที่ค้นหา
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
