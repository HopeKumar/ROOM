import React from 'react';
import { Volume2, VolumeX, Sliders, Sparkles, Mic, MicOff, X } from 'lucide-react';
import { MemberAudioControl } from '../types';

interface SpatialAudioControlPopoverProps {
  userName: string;
  userAvatar: string;
  audioControl: MemberAudioControl;
  onUpdateControl: (updated: Partial<MemberAudioControl>) => void;
  onClose: () => void;
}

export default function SpatialAudioControlPopover({
  userName,
  userAvatar,
  audioControl,
  onUpdateControl,
  onClose
}: SpatialAudioControlPopoverProps) {
  return (
    <div className="absolute right-0 top-full mt-2 w-72 bg-[#0f111a]/95 backdrop-blur-xl border border-white/10 rounded-2xl p-4 shadow-2xl z-40 text-white space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <img src={userAvatar} alt={userName} className="w-6 h-6 rounded-full object-cover border border-[#f26419]/50" />
          <span className="font-bold text-xs">{userName} Audio Controls</span>
        </div>
        <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Volume Slider */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-300 flex items-center gap-1.5">
            {audioControl.isMuted || audioControl.volume === 0 ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-[#f26419]" />}
            Volume
          </span>
          <span className="font-mono text-[11px] text-gray-400">{audioControl.isMuted ? 'Muted' : `${audioControl.volume}%`}</span>
        </div>
        <input 
          type="range"
          min="0"
          max="100"
          value={audioControl.isMuted ? 0 : audioControl.volume}
          onChange={(e) => onUpdateControl({ volume: Number(e.target.value), isMuted: Number(e.target.value) === 0 })}
          className="w-full accent-[#f26419] h-1.5 bg-white/10 rounded-lg cursor-pointer"
        />
      </div>

      {/* Spatial Audio Panning Slider */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-300 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-blue-400" />
            Spatial Positioning
          </span>
          <span className="font-mono text-[10px] text-gray-400">
            {audioControl.spatialPan < -20 ? 'Left Stage' : audioControl.spatialPan > 20 ? 'Right Stage' : 'Center'}
          </span>
        </div>
        <input 
          type="range"
          min="-100"
          max="100"
          value={audioControl.spatialPan}
          onChange={(e) => onUpdateControl({ spatialPan: Number(e.target.value) })}
          className="w-full accent-blue-400 h-1.5 bg-white/10 rounded-lg cursor-pointer"
        />
        <div className="flex justify-between text-[9px] text-gray-500 uppercase tracking-wider font-semibold">
          <span>L</span>
          <span>Center</span>
          <span>R</span>
        </div>
      </div>

      {/* AI Noise Suppression Toggle */}
      <div className="flex items-center justify-between pt-2 border-t border-white/5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-purple-400" />
          <span className="text-xs text-gray-300">Clean Voice AI</span>
        </div>
        <button 
          onClick={() => onUpdateControl({ noiseSuppression: !audioControl.noiseSuppression })}
          className={`w-9 h-5 rounded-full transition-colors relative p-0.5 ${
            audioControl.noiseSuppression ? 'bg-purple-600' : 'bg-white/20'
          }`}
        >
          <div className={`w-4 h-4 rounded-full bg-white transition-transform ${
            audioControl.noiseSuppression ? 'translate-x-4' : 'translate-x-0'
          }`} />
        </button>
      </div>

      {/* Quick Mute Toggle Button */}
      <button 
        onClick={() => onUpdateControl({ isMuted: !audioControl.isMuted })}
        className={`w-full py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
          audioControl.isMuted 
            ? 'bg-red-500/20 text-red-400 border border-red-500/30' 
            : 'bg-white/10 hover:bg-white/20 text-white'
        }`}
      >
        {audioControl.isMuted ? (
          <>
            <MicOff className="w-4 h-4" /> Unmute Member
          </>
        ) : (
          <>
            <Mic className="w-4 h-4 text-[#f26419]" /> Mute Member
          </>
        )}
      </button>
    </div>
  );
}
