import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Search, MapPin, CheckCircle, Loader2, X, Navigation } from 'lucide-react';
import { cn } from '../lib/utils';

export interface SelectedGooglePlace {
  name: string;
  address: string;
  lat?: number;
  lng?: number;
  placeId?: string;
  tripScope?: 'in_city' | 'outside_city';
}

export interface PlacePreset {
  id: string;
  name: string;
  subtitle?: string;
  lat?: number;
  lng?: number;
  tripScope?: 'in_city' | 'outside_city';
}

interface GooglePlaceSearchInputProps {
  label: string;
  icon?: 'pickup' | 'destination';
  placeholder: string;
  selectedPlace: SelectedGooglePlace | null;
  onSelect: (place: SelectedGooglePlace | null) => void;
  presets?: PlacePreset[];
  presetsTitle?: string;
  extraAction?: React.ReactNode;
  errorMessage?: string;
  badgeText?: string;
}

function isGmpQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const anyErr = err as Record<string, unknown> | null;
  return (
    anyErr?.status === 429 ||
    anyErr?.code === 'RESOURCE_EXHAUSTED' ||
    anyErr?.status === 'RESOURCE_EXHAUSTED' ||
    anyErr?.status === 'OVER_QUERY_LIMIT' ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceededError')
  );
}

// Haversine distance in km from SLB HIB Hat Yai base
function distanceFromHatYaiKm(lat: number, lng: number): number {
  const baseLat = 7.0244;
  const baseLng = 100.4748;
  const R = 6371;
  const dLat = ((lat - baseLat) * Math.PI) / 180;
  const dLng = ((lng - baseLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((baseLat * Math.PI) / 180) *
      Math.cos((lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function inferTripScope(text: string, lat?: number, lng?: number): 'in_city' | 'outside_city' {
  const lower = text.toLowerCase();
  const outsideKeywords = [
    'สะเดา',
    'sadao',
    'ปาดังเบซาร์',
    'padang',
    'จะนะ',
    'chana',
    'นาทวี',
    'na thawi',
    'เทพา',
    'thepha',
    'สะบ้าย้อย',
    'saba yoi',
    'สิงหนคร',
    'singhanakhon',
    'รัตภูมิ',
    'rattaphum',
    'ระโนด',
    'ranot',
    'สทิงพระ',
    'sathing phra',
    'ฉลุง',
    'chalong',
    'นอกเมือง',
    'ต่างจังหวัด',
    'พัทลุง',
    'สตูล',
    'ปัตตานี',
    'ยะลา',
    'นราธิวาส',
    'นครศรีธรรมราช',
    'ตรัง',
    'กระบี่',
    'ภูเก็ต',
    'กรุงเทพ',
    'bangkok',
  ];
  if (outsideKeywords.some((kw) => lower.includes(kw))) {
    return 'outside_city';
  }
  if (typeof lat === 'number' && typeof lng === 'number') {
    if (distanceFromHatYaiKm(lat, lng) > 40) {
      return 'outside_city';
    }
  }
  return 'in_city';
}

export default function GooglePlaceSearchInput({
  label,
  icon = 'destination',
  placeholder,
  selectedPlace,
  onSelect,
  presets = [],
  presetsTitle,
  extraAction,
  errorMessage,
  badgeText = 'Google Maps Search',
}: GooglePlaceSearchInputProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    setSuggestions([]);
  }, []);

  // Fetch Places API (New) Autocomplete suggestions with debouncing and session token
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    if (!placesLib) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setApiError(null);

    debounceTimerRef.current = setTimeout(async () => {
      try {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }

        const request: google.maps.places.AutocompleteRequest = {
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['th'],
          language: 'th',
          locationBias: {
            center: { lat: 7.0086, lng: 100.4747 },
            radius: 50000,
          },
        };

        const response = await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        setSuggestions(response?.suggestions || []);
      } catch (err) {
        if (isGmpQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setApiError('เกินขีดจำกัด Google Maps API ชั่วคราว — สามารถเลือกจากจุดมาตรฐานหรือพิมพ์ยืนยันได้');
        } else {
          console.warn('Places Autocomplete error:', err);
        }
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 300);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [query, placesLib]);

  const handleSelectSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;

    setIsLoading(true);
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });

      const displayName = place.displayName || prediction.mainText?.text || prediction.text.text;
      const formattedAddress = place.formattedAddress || prediction.text.text;
      const lat = place.location?.lat();
      const lng = place.location?.lng();

      const scope = inferTripScope(`${displayName} ${formattedAddress}`, lat, lng);

      onSelect({
        name: displayName,
        address: formattedAddress,
        lat,
        lng,
        placeId: place.id,
        tripScope: scope,
      });

      setQuery(displayName);
      setIsOpen(false);
      resetSession();
    } catch (err) {
      if (isGmpQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      // Graceful fallback using prediction text if fetchFields fails
      const fallbackText = prediction.mainText?.text || prediction.text.text;
      const fallbackAddr = prediction.text.text;
      onSelect({
        name: fallbackText,
        address: fallbackAddr,
        placeId: prediction.placeId,
        tripScope: inferTripScope(fallbackAddr),
      });
      setQuery(fallbackText);
      setIsOpen(false);
      resetSession();
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectPreset = (preset: PlacePreset) => {
    onSelect({
      name: preset.name,
      address: preset.subtitle || preset.name,
      lat: preset.lat,
      lng: preset.lng,
      tripScope: preset.tripScope || inferTripScope(preset.name, preset.lat, preset.lng),
    });
    setQuery(preset.name);
    setIsOpen(false);
    resetSession();
  };

  const handleConfirmManualText = () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    onSelect({
      name: trimmed,
      address: trimmed,
      tripScope: inferTripScope(trimmed),
    });
    setIsOpen(false);
    resetSession();
  };

  const matchingPresets = presets.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || (p.subtitle && p.subtitle.toLowerCase().includes(q));
  });

  return (
    <div ref={containerRef} className="space-y-2.5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <label className="text-xs font-black text-slate-700 uppercase tracking-widest flex items-center gap-2">
          {icon === 'pickup' ? (
            <MapPin className="w-4 h-4 text-indigo-600" />
          ) : (
            <Navigation className="w-4 h-4 text-red-500" />
          )}
          <span>{label}</span>
        </label>
        <div className="flex items-center gap-2 flex-wrap">
          {extraAction}
          <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
            {badgeText}
          </span>
        </div>
      </div>

      {/* Confirmed Selected Place Banner */}
      {selectedPlace && (
        <div
          className={cn(
            'p-3.5 rounded-2xl border-2 flex items-center justify-between gap-3 shadow-xs',
            icon === 'pickup'
              ? 'bg-gradient-to-r from-indigo-50 to-blue-50/70 border-indigo-300'
              : 'bg-gradient-to-r from-emerald-50 to-teal-50/80 border-emerald-400'
          )}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <CheckCircle
                className={cn(
                  'w-4 h-4 shrink-0',
                  icon === 'pickup' ? 'text-indigo-600' : 'text-emerald-600'
                )}
              />
              <span
                className={cn(
                  'text-xs font-black truncate',
                  icon === 'pickup' ? 'text-indigo-950' : 'text-emerald-950'
                )}
              >
                {selectedPlace.name}
              </span>
              {selectedPlace.tripScope === 'outside_city' && (
                <span className="px-2 py-0.5 bg-amber-100 text-amber-900 text-[10px] font-black rounded-md border border-amber-300">
                  นอกเมือง (จองล่วงหน้า 24 ชม.)
                </span>
              )}
            </div>
            {selectedPlace.address && selectedPlace.address !== selectedPlace.name && (
              <p className="text-[11px] text-slate-600 pl-6 truncate">{selectedPlace.address}</p>
            )}
            {typeof selectedPlace.lat === 'number' && typeof selectedPlace.lng === 'number' && (
              <p className="text-[10px] font-mono text-slate-500 pl-6">
                พิกัด: {selectedPlace.lat.toFixed(5)}, {selectedPlace.lng.toFixed(5)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              onSelect(null);
              setIsOpen(true);
            }}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-black shrink-0 transition-colors shadow-2xs"
          >
            เปลี่ยนจุดนี้
          </button>
        </div>
      )}

      {/* Google Maps Places Search Input */}
      <div className="relative">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            placeholder={placeholder}
            className={cn(
              'w-full pl-11 pr-16 py-3.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none text-xs sm:text-sm font-bold placeholder:text-slate-400 transition-all',
              errorMessage && 'border-red-500 bg-red-50'
            )}
          />
          <div className="absolute right-3 flex items-center gap-1.5">
            {isLoading && <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />}
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  resetSession();
                  setIsOpen(true);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                title="ล้างคำค้นหา"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Autocomplete Dropdown */}
        {isOpen && (
          <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 max-h-80 overflow-y-auto p-2 space-y-1">
            <div className="px-3 py-1.5 text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center justify-between border-b border-slate-100">
              <span>ค้นหาที่อยู่ด้วย Google Maps</span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-700 font-bold"
              >
                ปิด
              </button>
            </div>

            {apiError && (
              <div className="px-3 py-2 text-[11px] text-amber-800 bg-amber-50 rounded-xl border border-amber-200 font-medium">
                {apiError}
              </div>
            )}

            {/* Google Places API (New) Suggestions */}
            {suggestions.length > 0 && (
              <div className="space-y-1">
                {suggestions.map((suggestion, idx) => {
                  const pred = suggestion.placePrediction;
                  if (!pred) return null;
                  const mainText = pred.mainText?.text || pred.text.text;
                  const secondaryText = pred.secondaryText?.text || '';
                  return (
                    <button
                      key={pred.placeId || idx}
                      type="button"
                      onClick={() => handleSelectSuggestion(suggestion)}
                      className="w-full text-left p-2.5 rounded-xl hover:bg-indigo-50/70 transition-colors flex items-start justify-between gap-3 group"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <MapPin className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-black text-xs text-slate-900 group-hover:text-indigo-700 truncate">
                            {mainText}
                          </p>
                          {secondaryText && (
                            <p className="text-[11px] text-slate-500 truncate">{secondaryText}</p>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] font-black text-indigo-600 shrink-0 mt-0.5">
                        เลือก
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Presets / Known Organization Points */}
            {matchingPresets.length > 0 && (
              <div className="pt-1 border-t border-slate-100 space-y-1">
                {presetsTitle && (
                  <p className="px-3 py-1 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                    {presetsTitle}
                  </p>
                )}
                {matchingPresets.slice(0, 6).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className="w-full text-left p-2.5 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 group"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-slate-800 group-hover:text-indigo-600 truncate">
                        {preset.name}
                      </p>
                      {preset.subtitle && (
                        <p className="text-[10px] text-slate-500 truncate">{preset.subtitle}</p>
                      )}
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 group-hover:text-indigo-600 shrink-0">
                      ใช้จุดนี้
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Manual Confirm Fallback if user typed custom address */}
            {query.trim().length >= 2 && (
              <div className="pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleConfirmManualText}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50 text-slate-800 font-bold text-xs flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="truncate">ใช้ข้อความที่พิมพ์นี้: "{query.trim()}"</span>
                  <span className="text-[10px] bg-indigo-600 text-white px-2 py-0.5 rounded font-black shrink-0">
                    ยืนยัน
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {errorMessage && <p className="text-xs text-red-500 font-bold">{errorMessage}</p>}
    </div>
  );
}
