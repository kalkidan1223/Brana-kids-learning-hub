import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MdArrowBack, MdArrowForward, MdAdd, MdDelete,
  MdTextFields, MdImage, MdAudiotrack, MdVideocam, MdStyle,
  MdSave, MdArrowUpward, MdArrowDownward, MdUpload, MdClose, MdAutoAwesome,
  MdMic, MdStop, MdPlayArrow, MdPause, MdVolumeUp,
} from 'react-icons/md';
import axiosClient from '../../api/axiosClient';
import { resolveFileUrl, typeFromFileName } from '../../utils/fileUrl';
import BasicChildLessonExperience from '../child/BasicChildLessonExperience';
import { FIDEL_FAMILIES, ENGLISH_ALPHABET, findFidelFamily } from '../../utils/fidelData';
import {
  MATH_NUMBERS,
  MATH_SHAPES,
  MATH_OPERATIONS,
  SCIENCE_COLORS,
  SCIENCE_ANIMALS,
  SCIENCE_BODY_PARTS,
  SCIENCE_NATURE_FOOD,
} from '../../utils/subjectPresets';

const CONTENT_TYPES = [
  { id: 'sentence', label: 'Sentence + Audio', icon: MdAudiotrack, desc: 'Write a sentence and record or upload its spoken audio' },
  { id: 'card',  label: 'Learning Card',        icon: MdStyle,     desc: 'Character, number, or vocabulary card with symbol & meaning' },
  { id: 'text',  label: 'Text & Explanation',   icon: MdTextFields, desc: 'Simple explanations, stories, or instructions' },
  { id: 'audio', label: 'Audio & Pronunciation', icon: MdAudiotrack, desc: 'Voice recording or pronunciation guide' },
  { id: 'video', label: 'Video Demonstration',  icon: MdVideocam,  desc: 'Short engaging educational video' },
  { id: 'image', label: 'Picture / Illustration', icon: MdImage,   desc: 'Visual aid or diagram for children' },
];

const PRACTICE_TYPES = [
  { id: 'write_word', label: 'Write a Word', icon: '✍️', desc: 'Enter a word for the child to trace and write' },
  { id: 'write_sentence', label: 'Write a Sentence', icon: '📝', desc: 'Enter a sentence for the child to trace and write' },
  { id: 'write_name', label: 'Write Your Name', icon: '👤', desc: 'The child traces the name saved in their profile' },
  { id: 'arrange_word', label: 'Arrange a Word / Fidel', icon: '🔤', desc: 'Reorder letters to form the instructor’s word' },
  { id: 'arrange_sentence', label: 'Arrange a Sentence', icon: '🧩', desc: 'Reorder words to form the instructor’s sentence' },
  { id: 'matching',        label: 'Matching Pairs',           icon: '🔗', desc: 'Connect matching words, pictures, or letters' },
  { id: 'listening',       label: 'Listen & Pick',            icon: '🎧', desc: 'Hear sound & pick matching word, animal, symbol, or letter' },
  { id: 'letter_tracing',  label: 'Write / Trace Sequence',   icon: '✏️', desc: 'Trace letters (ሀ, ሁ, ሂ...) or numbers in order' },
  { id: 'counting',        label: 'Counting Practice',        icon: '🔢', desc: 'Count items and pick the right number' },
  { id: 'multiple_choice', label: 'Multiple Choice',          icon: '❓', desc: 'Fun question with 4 answer options' },
  { id: 'true_false',      label: 'True or False',             icon: '✅', desc: 'Read a statement and choose true or false' },
  { id: 'fill_in_the_blank', label: 'Fill in the Blank',       icon: '✏️', desc: 'Complete a sentence with the missing word' },
  { id: 'vocabulary_practice', label: 'Vocabulary Cards',      icon: '📚', desc: 'Learn words and their meanings' },
  { id: 'reading',         label: 'Reading',                   icon: '📖', desc: 'Read a passage and respond' },
  { id: 'story_reading',   label: 'Story Reading',              icon: '📚', desc: 'Read a short story passage' },
  { id: 'writing',         label: 'Written Response',          icon: '📝', desc: 'Write an answer for instructor review' },
  { id: 'drawing',         label: 'Drawing',                   icon: '🎨', desc: 'Draw a response for instructor review' },
  { id: 'coloring',        label: 'Coloring',                  icon: '🖍️', desc: 'Color a picture and submit it' },
  { id: 'speaking',        label: 'Speaking',                  icon: '🎙️', desc: 'Record a spoken response' },
  { id: 'pronunciation',   label: 'Pronunciation',              icon: '🗣️', desc: 'Practice saying a word or sound' },
  { id: 'worksheet',       label: 'Worksheet',                 icon: '📄', desc: 'Open and complete a worksheet' },
  { id: 'puzzle',          label: 'Puzzle',                    icon: '🧩', desc: 'Give the child a puzzle prompt to solve' },
  { id: 'number_tracing',  label: 'Number Tracing',            icon: '🔢', desc: 'Trace the numbers you choose' },
  { id: 'drag_and_drop',   label: 'Put in Order',             icon: '📋', desc: 'Arrange letters or words in correct sequence' },
  { id: 'math_ops',        label: 'Math (+, -, ×, ÷)',        icon: '➕', desc: 'Visual addition, subtraction, multiplication & division' },
];

const GUIDED_QUIZ_TYPES = [
  { value: 'mcq', label: 'Multiple Choice', icon: '📝' },
  { value: 'true_false', label: 'True / False', icon: '✓' },
  { value: 'fill_in_the_blank', label: 'Fill in the Blank', icon: '✏️' },
  { value: 'matching', label: 'Matching', icon: '🔗' },
  { value: 'short_answer', label: 'Short Answer', icon: '💬' },
  { value: 'picture', label: 'Picture Question', icon: '🖼️' },
  { value: 'audio', label: 'Audio Question', icon: '🎵' },
];

function move(arr, idx, dir) {
  const next = idx + dir;
  if (next < 0 || next >= arr.length) return arr;
  const copy = [...arr];
  [copy[idx], copy[next]] = [copy[next], copy[idx]];
  return copy;
}

function videoEmbedUrl(url) {
  const value = String(url || '').trim();
  const youtube = value.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/i);
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`;
  const vimeo = value.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return '';
}

// Shared file-upload button
function UploadButton({ onUploaded, accept = 'audio/*,image/*,.pdf,.mp4,.mov', label = 'Upload File' }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const { data } = await axiosClient.post('/uploads/file', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      onUploaded(data.url || data.file_url || data.path || '', data);
    } catch (err) {
      alert(err.response?.data?.error || 'Upload failed. Try again.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  return (
    <>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={handleFile} />
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
      >
        <MdUpload />
        {busy ? 'Uploading…' : label}
      </button>
    </>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Voice & Audio Recorder / Uploader / Player Control
// Enables recording direct from mic, uploading audio files, or entering audio URLs
// Works both in compact mode (7-grid column) and expanded mode (tab detail view).
// ────────────────────────────────────────────────────────────────────────────
function VoiceAudioControl({
  audioUrl,
  onAudioChange,
  compact = false,
  symbol = '',
  word = '',
  orderName = '',
  fallbackSpeak = null,
}) {
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [tempUrl, setTempUrl] = useState('');

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerRef = useRef(null);
  const currentAudioRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try { mediaRecorderRef.current.stop(); } catch (e) {}
      }
      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
      }
    };
  }, []);

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert('Microphone access is not supported by this browser. Please use Chrome, Edge, or Firefox.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];

      let mimeType = '';
      if (typeof MediaRecorder !== 'undefined') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/webm')) {
          mimeType = 'audio/webm';
        } else if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
          mimeType = 'audio/ogg;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        }
      }

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const chosenMime = mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: chosenMime });
        if (blob.size === 0) return;

        setUploading(true);
        try {
          const form = new FormData();
          const ext = chosenMime.includes('ogg') ? 'ogg' : chosenMime.includes('mp4') ? 'm4a' : 'webm';
          const file = new File([blob], `voice-${symbol || 'letter'}-${Date.now()}.${ext}`, {
            type: chosenMime.split(';')[0],
          });
          form.append('file', file);

          const { data } = await axiosClient.post('/uploads/file', form, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          const url = data.url || data.file_url || data.path;
          if (url) {
            onAudioChange(url);
          } else {
            const reader = new FileReader();
            reader.readAsDataURL(blob);
            reader.onloadend = () => onAudioChange(reader.result);
          }
        } catch (err) {
          console.warn('Backend upload failed, saving as local audio data URI:', err);
          const reader = new FileReader();
          reader.readAsDataURL(blob);
          reader.onloadend = () => onAudioChange(reader.result);
        } finally {
          setUploading(false);
        }
      };

      recorder.start(100);
      setRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Microphone error:', err);
      alert('Could not access microphone. Please allow microphone permissions in your browser address bar.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try { mediaRecorderRef.current.stop(); } catch (e) {}
    }
    setRecording(false);
  };

  const togglePlay = () => {
    if (isPlaying) {
      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
      }
      setIsPlaying(false);
      return;
    }
    if (audioUrl) {
      const resolved = resolveFileUrl(audioUrl);
      const audio = new Audio(resolved);
      currentAudioRef.current = audio;
      setIsPlaying(true);
      audio.play()
        .then(() => {
          audio.onended = () => setIsPlaying(false);
        })
        .catch((e) => {
          console.warn('Playback error:', e);
          setIsPlaying(false);
          if (fallbackSpeak) fallbackSpeak();
          else alert('Could not play audio. File may be unreachable.');
        });
    } else if (fallbackSpeak) {
      fallbackSpeak();
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const { data } = await axiosClient.post('/uploads/file', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      onAudioChange(data.url || data.file_url || data.path || '');
      setShowUrlModal(false);
    } catch (err) {
      alert(err.response?.data?.error || 'Audio upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  // Compact Mode (for each of the 7 columns in the Grid View)
  if (compact) {
    return (
      <div className="space-y-1 w-full min-w-0">
        {/* If audio recorded/provided */}
        {audioUrl ? (
          <div className="flex items-center justify-between gap-1 p-1 bg-emerald-50 border border-emerald-300 rounded-lg text-[10px]">
            <button
              type="button"
              onClick={togglePlay}
              className="flex items-center gap-1 font-black text-emerald-800 hover:text-emerald-950 truncate cursor-pointer"
              title="Play voice recording"
            >
              <span>{isPlaying ? '⏸️' : '▶️'}</span>
              <span className="truncate">{isPlaying ? 'Stop' : 'Voice'}</span>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTempUrl(audioUrl);
                  setShowUrlModal(true);
                }}
                className="text-emerald-700 hover:text-emerald-900 font-bold px-0.5 cursor-pointer"
                title="Edit audio URL or replace file"
              >
                ✏️
              </button>
              <button
                type="button"
                onClick={() => {
                  if (currentAudioRef.current) currentAudioRef.current.pause();
                  setIsPlaying(false);
                  onAudioChange('');
                }}
                className="text-red-500 hover:text-red-700 font-black px-0.5 cursor-pointer"
                title="Delete voice recording"
              >
                ✕
              </button>
            </div>
          </div>
        ) : recording ? (
          <button
            type="button"
            onClick={stopRecording}
            className="w-full text-[10px] font-black py-1 px-1 bg-red-600 text-white rounded-lg animate-pulse flex items-center justify-center gap-1 shadow-sm cursor-pointer"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
            ⏹️ Stop ({recordingSeconds}s)
          </button>
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={startRecording}
              disabled={uploading}
              className="flex-1 text-[10px] font-black py-1 px-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition shadow-xs flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
              title="Record your voice with microphone"
            >
              <span>🎙️</span>
              <span>{uploading ? '...' : 'Record'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTempUrl(audioUrl || '');
                setShowUrlModal(true);
              }}
              className="p-1 text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-300 font-bold cursor-pointer"
              title="Upload audio file or enter URL"
            >
              📁
            </button>
          </div>
        )}

        {/* Mini test button */}
        <button
          type="button"
          onClick={togglePlay}
          className={`w-full text-[10px] font-bold py-1 px-1 rounded transition cursor-pointer truncate ${
            audioUrl
              ? 'bg-emerald-100/80 text-emerald-800 hover:bg-emerald-200 border border-emerald-300'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
          }`}
          title={audioUrl ? 'Test your voice recording' : 'Test text-to-speech'}
        >
          {isPlaying ? '⏸️ Stop' : '🔊 Test'}
        </button>

        {/* Modal / Dialog for Custom URL & Upload */}
        {showUrlModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="bg-white rounded-2xl p-4 shadow-xl border border-slate-200 w-full max-w-sm space-y-3 text-left">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-black text-slate-800 uppercase">
                  Audio for {symbol} ({orderName})
                </span>
                <button
                  type="button"
                  onClick={() => setShowUrlModal(false)}
                  className="text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Audio URL (Web link or file path)
                </label>
                <input
                  type="text"
                  value={tempUrl}
                  onChange={(e) => setTempUrl(e.target.value)}
                  placeholder="https://... or /uploads/..."
                  className="w-full text-xs p-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onAudioChange(tempUrl.trim());
                    setShowUrlModal(false);
                  }}
                  className="flex-1 py-1.5 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 cursor-pointer"
                >
                  Save URL
                </button>
                <label className="flex-1 text-center py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border rounded-xl text-xs font-bold cursor-pointer">
                  {uploading ? 'Uploading...' : 'Upload File'}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Full / Expanded Mode (for Tab View & Card block)
  return (
    <div className="space-y-2.5 bg-amber-50/50 p-3.5 rounded-xl border border-amber-200 min-w-0 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
        <label className="text-xs font-bold text-amber-900 block truncate">
          Audio & Voice Recording {orderName ? `(${orderName})` : ''}
        </label>
        {audioUrl ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0 w-fit">
            ✅ Voice Ready
          </span>
        ) : (
          <span className="text-[10px] text-amber-700 font-medium shrink-0">
            Record or upload audio
          </span>
        )}
      </div>

      {/* Recording & Playback Strip */}
      {recording ? (
        <div className="p-3 bg-red-50 border-2 border-red-300 rounded-xl flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
            <span className="text-xs font-black text-red-700">
              Recording with Microphone... ({recordingSeconds}s)
            </span>
          </div>
          <button
            type="button"
            onClick={stopRecording}
            className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-black rounded-lg shadow-sm cursor-pointer"
          >
            ⏹️ Stop Recording
          </button>
        </div>
      ) : audioUrl ? (
        <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-lg shadow-xs cursor-pointer shrink-0"
            >
              <span>{isPlaying ? '⏸️ Pause' : '▶️ Listen to Recording'}</span>
            </button>
            <span className="text-xs text-emerald-800 font-bold truncate">
              {audioUrl.startsWith('data:') ? '🎙️ Mic Recording' : audioUrl.split('/').pop()}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (currentAudioRef.current) currentAudioRef.current.pause();
              setIsPlaying(false);
              onAudioChange('');
            }}
            className="text-xs text-red-600 hover:text-red-800 font-bold px-2 py-1 cursor-pointer shrink-0"
          >
            🗑️ Remove
          </button>
        </div>
      ) : (
        <div>
          <button
            type="button"
            onClick={startRecording}
            disabled={uploading}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 bg-purple-600 hover:bg-purple-700 text-white text-xs font-black rounded-xl shadow-xs transition cursor-pointer disabled:opacity-50"
          >
            <MdMic className="text-base" />
            <span>{uploading ? 'Processing audio...' : 'Record My Voice with Mic'}</span>
          </button>
        </div>
      )}

      {/* URL input - full width inside container */}
      <div>
        <input
          type="text"
          value={audioUrl || ''}
          onChange={(e) => onAudioChange(e.target.value)}
          placeholder="Audio URL (or upload audio file below)"
          className="w-full rounded-lg border border-amber-300 p-2 bg-white text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
        />
      </div>

      {/* Upload and Test buttons inside container boundary */}
      <div className="grid grid-cols-2 gap-2">
        <label className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs truncate">
          <MdUpload className="text-sm shrink-0" />
          <span className="truncate">Upload File</span>
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={handleFileUpload}
          />
        </label>
        <button
          type="button"
          onClick={togglePlay}
          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-bold cursor-pointer transition shadow-2xs truncate ${
            audioUrl
              ? 'border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
          title={audioUrl ? 'Test your voice recording' : 'Test speech pronunciation'}
        >
          <span>{isPlaying ? '⏸️ Stop' : '🔊 Test'}</span>
        </button>
      </div>
      <p className="text-[11px] text-amber-700 font-medium">
        💡 Children will hear your recorded voice when tapping &quot;Say It!&quot; during the lesson.
      </p>
    </div>
  );
}

export default function BasicGuidedLessonBuilder({ initialCourseId, initialLessonId, courses = [], onCancel }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [loadingLesson, setLoadingLesson] = useState(Boolean(initialLessonId));
  const [error, setError] = useState('');
  const [partialSavedLessonId, setPartialSavedLessonId] = useState(null);
  const [status, setStatus] = useState('active');
  const originalIds = useRef({ materials: [], videos: [], activities: [] });

  // ── Step 1: Lesson Info ──────────────────────────────────────────────────
  const [info, setInfo] = useState({
    course_id: initialCourseId || (courses[0]?.course_id || ''),
    title: '',
    description: '',
    learning_objectives: '',
    prerequisites: '',
    teacher_notes: '',
    instructions: '',
    estimated_duration_minutes: 15,
    order_index: 0,
    difficulty_level: 'beginner',
  });

  // ── Step 2: Content Blocks ───────────────────────────────────────────────
  const [contentBlocks, setContentBlocks] = useState([
    {
      id: 'block-1',
      block_type: 'card',
      title: 'Introduction Card',
      symbol: '',
      word: '',
      translation: '',
      audio_url: '',
      description: '',
    },
  ]);

  // ── Step 4: Activities and Practice ─────────────────────────────────────
  const [practiceBlocks, setPracticeBlocks] = useState([]);
  const [curriculumObjectives, setCurriculumObjectives] = useState([]);
  const [materialBlocks, setMaterialBlocks] = useState([]);
  const [quiz, setQuiz] = useState({
    title: '', description: '', instructions: '', time_limit_minutes: '',
    attempt_limit: '1', passing_score: '', max_score: '',
    shuffle_questions: false, show_result_immediately: true, status: 'active', questions: [],
  });
  const [quizDraft, setQuizDraft] = useState({ question_text: '', question_type: 'mcq', options: ['', '', '', ''], correct_answer: '', explanation: '', points: 1, media_url: '', pairs: [{ question: '', answer: '' }, { question: '', answer: '' }] });
  const [quizPreviewOpen, setQuizPreviewOpen] = useState(false);
  const [editingQuizQuestion, setEditingQuizQuestion] = useState(false);

  // ── Fidel, English, Math & Science Pickers ─────────────────────────────
  const [fidelPickerOpen, setFidelPickerOpen] = useState(false);
  const [selectedFidelBase, setSelectedFidelBase] = useState('ሀ');
  const [englishPickerOpen, setEnglishPickerOpen] = useState(false);
  const [mathPickerOpen, setMathPickerOpen] = useState(false);
  const [mathTab, setMathTab] = useState('numbers'); // 'numbers', 'shapes', 'operations'
  const [sciencePickerOpen, setSciencePickerOpen] = useState(false);
  const [scienceTab, setScienceTab] = useState('colors'); // 'colors', 'animals', 'body', 'nature'
  const [selectedTargetBlockId, setSelectedTargetBlockId] = useState(null);

  useEffect(() => {
    if (!initialLessonId) return;
    let cancelled = false;
    async function loadGuidedLesson() {
      setLoadingLesson(true);
      setError('');
      try {
        const { data } = await axiosClient.get(`/lessons/${initialLessonId}`);
        if (cancelled) return;
        const lesson = data.lesson || {};
        setInfo((current) => ({
          ...current,
          course_id: String(lesson.course_id || initialCourseId || current.course_id || ''),
          title: lesson.title || '',
          description: lesson.description || '',
          learning_objectives: lesson.learning_objectives || '',
          prerequisites: lesson.prerequisites || '',
          teacher_notes: lesson.teacher_notes || '',
          instructions: lesson.instructions || '',
          estimated_duration_minutes: lesson.estimated_duration_minutes || 15,
          order_index: lesson.order_index || 0,
          difficulty_level: lesson.difficulty_level || 'beginner',
        }));
        setStatus(lesson.status || 'active');

        const materials = data.materials || [];
        const videos = data.videos || [];
        const activities = data.activities || [];
        originalIds.current = {
          materials: materials.map((item) => String(item.id)),
          videos: videos.map((item) => String(item.id)),
          activities: activities.map((item) => String(item.id)),
        };
        const blocks = [];
        const files = [];
        for (const material of materials) {
          const metadata = material.metadata || {};
          const kind = metadata.type === 'learning_card' ? (metadata.card_type === 'sentence' ? 'sentence' : 'card')
            : metadata.type === 'text_block' ? 'text'
            : metadata.type === 'audio_block' ? 'audio'
            : metadata.type === 'image_block' ? 'image' : null;
          if (kind) {
            blocks.push({
              id: `material-${material.id}`, material_id: material.id, block_type: kind,
              title: material.title || '', description: material.description || '',
              symbol: metadata.symbol || '', word: metadata.word || '', translation: metadata.translation || '',
              audio_url: metadata.audio_url || (kind === 'audio' ? material.file_url : ''),
              sentence: metadata.sentence || '', content: material.content || '',
              transcript: material.content || '', file_url: material.file_url || '', caption: material.description || '',
            });
          } else {
            files.push({ id: String(material.id), material_id: material.id, title: material.title || '',
              description: material.description || '', type: material.type || 'pdf', file_url: material.file_url || '' });
          }
        }
        for (const video of videos) {
          blocks.push({ id: `video-${video.id}`, video_id: video.id, block_type: 'video',
            title: video.title || '', video_url: video.video_url || '', instructions: video.description || '',
            thumbnail_url: video.thumbnail_url || '', duration_seconds: video.duration_seconds || '',
            completion_threshold: video.completion_threshold ?? 90 });
        }
        setContentBlocks(blocks);
        setMaterialBlocks(files);
        setPracticeBlocks(activities.map((activity) => ({
          id: `activity-${activity.id}`, activity_id: activity.id, title: activity.title || '',
          activity_type: activity.activity_type, instructions: activity.instructions || '',
          difficulty: activity.difficulty || 'beginner', estimated_time_minutes: activity.estimated_time_minutes || '',
          max_score: activity.max_score ?? 100,
          ...(activity.activity_config || {}), original_config: activity.activity_config || {},
        })));

        const quizSummary = (data.quizzes || [])[0];
        if (quizSummary) {
          const { data: quizData } = await axiosClient.get(`/quizzes/${quizSummary.id}`);
          if (cancelled) return;
          const savedQuiz = quizData.quiz || quizSummary;
          setQuiz({
            id: savedQuiz.id,
            title: savedQuiz.title || '', description: savedQuiz.description || '', instructions: savedQuiz.instructions || '',
            time_limit_minutes: savedQuiz.time_limit_seconds ? Math.ceil(savedQuiz.time_limit_seconds / 60) : '',
            attempt_limit: savedQuiz.attempt_limit || 1, passing_score: savedQuiz.passing_score ?? '',
            max_score: savedQuiz.max_score ?? '', shuffle_questions: Boolean(savedQuiz.shuffle_questions),
            show_result_immediately: savedQuiz.show_result_immediately !== false, status: savedQuiz.status || 'active',
            questions: (quizData.questions || []).map((question) => ({
              ...question,
              options: Array.isArray(question.options) ? question.options : ['', '', '', ''],
              pairs: question.options?.pairs || [{ question: '', answer: '' }, { question: '', answer: '' }],
              media_url: question.question_config?.media_url || '',
            })),
          });
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError.response?.data?.error || 'Could not load this lesson for editing. Please try again.');
      } finally {
        if (!cancelled) setLoadingLesson(false);
      }
    }
    loadGuidedLesson();
    return () => { cancelled = true; };
  }, [initialLessonId, initialCourseId]);

  const selectedCourse = courses.find((c) => String(c.course_id) === String(info.course_id));
  // Each matching row is independently answered and scored as one quiz item.
  const quizItemCount = quiz.questions.reduce((count, question) => (
    count + (question.question_type === 'matching'
      ? (question.options?.pairs?.length || question.pairs?.length || 0)
      : 1)
  ), 0);

  useEffect(() => {
    let active = true;

    async function loadCurriculumObjectives() {
      if (!info.course_id) {
        setCurriculumObjectives([]);
        return;
      }

      try {
        let course = selectedCourse;
        if (!course?.grade_level_id || !course?.subject_id) {
          const { data } = await axiosClient.get(`/instructor/courses/${info.course_id}`);
          course = data.course;
        }

        const params = {};
        if (course?.grade_level_id) params.grade_level_id = course.grade_level_id;
        if (course?.subject_id) params.subject_id = course.subject_id;
        const { data } = await axiosClient.get('/curriculum-objectives', { params });
        if (active) setCurriculumObjectives(data.objectives || []);
      } catch (err) {
        console.error('Error fetching curriculum objectives:', err);
        if (active) {
          setCurriculumObjectives([]);
          setError(err.response?.data?.error || 'Could not load curriculum skills. Practice activities can still be added without one.');
        }
      }
    }

    loadCurriculumObjectives();
    return () => {
      active = false;
    };
  }, [info.course_id]);

  const validateLearningContent = () => {
    if (contentBlocks.length === 0) return 'Add at least one learning content block before continuing.';
    const incomplete = contentBlocks.find((block) => {
      if (block.block_type === 'fidel_family') return !(block.forms || []).some((form) => form.symbol || form.word);
      if (block.block_type === 'card') return !(block.symbol?.trim() || block.word?.trim());
      if (block.block_type === 'text') return !block.content?.trim();
      if (block.block_type === 'audio') return !(block.audio_url?.trim() || block.transcript?.trim());
      if (block.block_type === 'video') return !block.video_url?.trim();
      if (block.block_type === 'image') return !(block.file_url?.trim() || block.caption?.trim());
      return false;
    });
    if (!incomplete) return null;
    const label = CONTENT_TYPES.find((type) => type.id === incomplete.block_type)?.label || 'Learning Card';
    return `Complete or remove the ${label} block before continuing.`;
  };

  const validateQuiz = () => {
    if ((quiz.title.trim() && quiz.questions.length === 0) || (!quiz.title.trim() && quiz.questions.length > 0)) {
      return 'Add a quiz title and at least one question, or clear the quiz title to skip it.';
    }
    if (quiz.time_limit_minutes && Number(quiz.time_limit_minutes) < 1) return 'Time limit must be at least one minute.';
    if (!Number.isInteger(Number(quiz.attempt_limit)) || Number(quiz.attempt_limit) < 1) return 'Attempts allowed must be a whole number of at least one.';
    if (quiz.passing_score !== '' && (Number(quiz.passing_score) < 0 || Number(quiz.passing_score) > 100)) return 'Passing score must be between 0 and 100 percent.';
    if (quiz.max_score !== '' && Number(quiz.max_score) < 1) return 'Maximum score must be at least one.';
    return null;
  };

  const saveQuizQuestionDraft = () => {
    const base = { ...quizDraft, question_text: quizDraft.question_text.trim(), points: Number(quizDraft.points) || 1 };
    if (base.question_type === 'matching') {
      // Keep the required database field populated without asking the teacher
      // for a redundant prompt; the matching rows are the question items.
      base.question_text = base.question_text || 'Match each item with its pair.';
    } else if (!base.question_text) return setError('Enter the question text first.');
    if (base.question_type === 'mcq') {
      const options = base.options.map((option) => option.trim()).filter(Boolean);
      if (options.length < 2 || !options.includes(base.correct_answer)) return setError('Add at least two choices and select the correct answer.');
      base.options = options;
    } else if (base.question_type === 'true_false') {
      if (!['true', 'false'].includes(base.correct_answer)) return setError('Choose whether the correct answer is True or False.');
      base.options = undefined;
    } else if (base.question_type === 'matching') {
      const pairs = base.pairs.filter((pair) => pair.question.trim() && pair.answer.trim()).map((pair) => ({ question: pair.question.trim(), answer: pair.answer.trim() }));
      if (pairs.length < 2) return setError('Add at least two complete matching pairs.');
      base.options = { pairs };
      base.correct_answer = JSON.stringify(pairs.map((_, index) => index));
    } else {
      if (!base.correct_answer.trim()) return setError('Enter the expected correct answer.');
      base.options = undefined;
      if (['picture', 'audio'].includes(base.question_type) && !base.media_url.trim()) return setError('Add a media URL for this question.');
    }
    if (editingQuizQuestion) {
      setQuiz((state) => ({ ...state, questions: state.questions.map((question, index) => index === editingQuizQuestion.index ? base : question) }));
      setEditingQuizQuestion(false);
    } else {
      setQuiz((state) => ({ ...state, questions: [...state.questions, base] }));
    }
    setQuizDraft({ question_text: '', question_type: 'mcq', options: ['', '', '', ''], correct_answer: '', explanation: '', points: 1, media_url: '', pairs: [{ question: '', answer: '' }, { question: '', answer: '' }] });
    setError('');
  };

  // Speech helper for live audio test inside the builder
  const speakWord = (text) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[\u1200-\u137F]/.test(text) ? 'am-ET' : 'en-US';
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  // ── Content block helpers ────────────────────────────────────────────────
  const appendContentBlock = (block) => setContentBlocks((prev) => {
    const hasOnlyEmptyIntro = prev.length === 1
      && prev[0].block_type === 'card'
      && /introduction\s+card/i.test(prev[0].title || '')
      && !prev[0].symbol && !prev[0].word && !prev[0].audio_url && !prev[0].description;
    return hasOnlyEmptyIntro ? [block] : [...prev, block];
  });

  const addContentBlock = (type) => {
    const id = `block-${Date.now()}`;
    const base = { id, block_type: type, title: '', description: '' };
    if (type === 'card')  return setContentBlocks(prev => [...prev, { ...base, title: 'Learning Card', symbol: '', word: '', translation: '', audio_url: '' }]);
    if (type === 'text')  return setContentBlocks(prev => [...prev, { ...base, title: 'Read Along', content: '' }]);
    if (type === 'audio') return setContentBlocks(prev => [...prev, { ...base, title: 'Listen & Repeat', audio_url: '', transcript: '' }]);
    if (type === 'video') return setContentBlocks(prev => [...prev, { ...base, title: 'Fun Video', video_url: '', instructions: '' }]);
    if (type === 'image') return setContentBlocks(prev => [...prev, { ...base, title: 'Picture', file_url: '', caption: '' }]);
  };
  const removeContentBlock = (id) => setContentBlocks(prev => prev.filter(b => b.id !== id));
  const updateContentBlock = (id, field, value) =>
    setContentBlocks(prev => prev.map(b => b.id === id ? { ...b, [field]: value } : b));
  const moveContent = (idx, dir) => setContentBlocks(prev => move(prev, idx, dir));

  // ── Fidel Family (Unified Card Block) helpers ────────────────────────────
  // Inserts ONE cohesive Fidel Family block holding all 7 forms, preventing jerky multi-card overflow!
  const insertFidelFamilyBlocks = (family, replaceFirstIfEmpty = true) => {
    if (!family || !family.forms) return;

    const newFamilyBlock = {
      id: `block-fidel-${family.base}-${Date.now()}`,
      block_type: 'fidel_family',
      title: `የ${family.base} ቤተሰብ (${family.name})`,
      family_base: family.base,
      family_name: family.name,
      forms: family.forms.map((f) => ({
        symbol: f.symbol,
        order: f.order,
        sound: f.sound,
        word: f.word,
        translation: f.translation,
        audio_url: '',
      })),
      activeFormIndex: 0,
      viewMode: 'tabs', // 'tabs' or 'grid'
      description: `የ${family.base} ቤተሰብ (7 forms: ${family.forms.map(f => f.symbol).join(', ')})`,
    };

    setContentBlocks((prev) => {
      if (replaceFirstIfEmpty && prev.length === 1 && prev[0].block_type === 'card' && !prev[0].symbol && !prev[0].word) {
        return [newFamilyBlock];
      }
      return [...prev, newFamilyBlock];
    });

    if (!info.title.trim()) {
      setInfo((prev) => ({ ...prev, title: `የፊደል ትምህርት: የ${family.base} ቤተሰብ (${family.name})` }));
    }
    setFidelPickerOpen(false);
  };

  const convertCardToFidelFamily = (blockId, family) => {
    if (!family || !family.forms) return;
    setContentBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;

      const newFamilyBlock = {
        id: prev[idx].id || `block-fidel-${family.base}-${Date.now()}`,
        block_type: 'fidel_family',
        title: `የ${family.base} ቤተሰብ (${family.name})`,
        family_base: family.base,
        family_name: family.name,
        forms: family.forms.map((f) => ({
          symbol: f.symbol,
          order: f.order,
          sound: f.sound,
          word: f.word,
          translation: f.translation,
          audio_url: '',
        })),
        activeFormIndex: 0,
        viewMode: 'tabs',
        description: `የ${family.base} ቤተሰብ (7 forms: ${family.forms.map(f => f.symbol).join(', ')})`,
      };

      const copy = [...prev];
      copy.splice(idx, 1, newFamilyBlock);
      return copy;
    });

    if (!info.title.trim()) {
      setInfo((prev) => ({ ...prev, title: `የፊደል ትምህርት: የ${family.base} ቤተሰብ (${family.name})` }));
    }
  };

  const updateFidelFamilyForm = (blockId, formIdx, field, value) => {
    setContentBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId) return b;
        const newForms = [...(b.forms || [])];
        if (newForms[formIdx]) {
          newForms[formIdx] = { ...newForms[formIdx], [field]: value };
        }
        return { ...b, forms: newForms };
      })
    );
  };

  const setFidelFamilyActiveIndex = (blockId, formIdx) => {
    setContentBlocks((prev) =>
      prev.map((b) => (b.id === blockId ? { ...b, activeFormIndex: formIdx } : b))
    );
  };

  const toggleFidelFamilyViewMode = (blockId) => {
    setContentBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId ? { ...b, viewMode: b.viewMode === 'grid' ? 'tabs' : 'grid' } : b
      )
    );
  };

  const unpackFidelFamilyToIndividualCards = (blockId) => {
    setContentBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;
      const b = prev[idx];
      const unpackedCards = (b.forms || []).map((f, i) => ({
        id: `block-fidel-${Date.now()}-${i}`,
        block_type: 'card',
        title: `${f.symbol} (${f.order})`,
        symbol: f.symbol,
        word: f.word,
        translation: f.translation,
        description: `${b.family_name || 'Fidel'} - ${f.order} (${f.sound || ''})`,
        audio_url: f.audio_url || '',
      }));
      const copy = [...prev];
      copy.splice(idx, 1, ...unpackedCards);
      return copy;
    });
  };

  const insertSingleFidelCard = (form, family) => {
    const newCard = {
      id: `block-fidel-${Date.now()}`,
      block_type: 'card',
      title: `${form.symbol} (${form.order})`,
      symbol: form.symbol,
      word: form.word,
      translation: form.translation,
      description: `${family.name} - ${form.order} (${form.sound})`,
      audio_url: '',
    };

    setContentBlocks((prev) => {
      if (selectedTargetBlockId) {
        return prev.map((b) => (b.id === selectedTargetBlockId ? { ...b, ...newCard, id: b.id } : b));
      }
      if (prev.length === 1 && prev[0].block_type === 'card' && !prev[0].symbol && !prev[0].word) {
        return [newCard];
      }
      return [...prev, newCard];
    });

    setSelectedTargetBlockId(null);
    setFidelPickerOpen(false);
  };

  // ── English Alphabet Card helper ─────────────────────────────────────────
  const insertEnglishLetterCard = (item) => {
    const newCard = {
      id: `block-en-${Date.now()}`,
      block_type: 'card',
      title: `Letter ${item.letter}`,
      symbol: item.letter,
      word: item.word,
      translation: item.translation,
      description: `English Alphabet: ${item.letter} is for ${item.word}`,
      audio_url: '',
    };

    setContentBlocks((prev) => {
      if (selectedTargetBlockId) {
        return prev.map((b) => (b.id === selectedTargetBlockId ? { ...b, ...newCard, id: b.id } : b));
      }
      if (prev.length === 1 && prev[0].block_type === 'card' && !prev[0].symbol && !prev[0].word) {
        return [newCard];
      }
      return [...prev, newCard];
    });

    if (!info.title.trim()) {
      setInfo((prev) => ({ ...prev, title: `English Letter: ${item.letter}` }));
    }
    setSelectedTargetBlockId(null);
    setEnglishPickerOpen(false);
  };

  // ── Mathematics Card helper ──────────────────────────────────────────────
  const insertMathCard = (item) => {
    const newCard = {
      id: `block-math-${Date.now()}`,
      block_type: 'card',
      title: `${item.word} (${item.symbol})`,
      symbol: item.symbol,
      word: item.word,
      translation: item.amharic || (item.dots ? `${item.amharic} · ${item.dots}` : ''),
      description: item.desc || `Mathematics: ${item.symbol} represents ${item.word}`,
      audio_url: '',
    };

    setContentBlocks((prev) => {
      if (selectedTargetBlockId) {
        return prev.map((b) => (b.id === selectedTargetBlockId ? { ...b, ...newCard, id: b.id } : b));
      }
      if (prev.length === 1 && prev[0].block_type === 'card' && !prev[0].symbol && !prev[0].word) {
        return [newCard];
      }
      return [...prev, newCard];
    });

    if (!info.title.trim()) {
      setInfo((prev) => ({ ...prev, title: `Math Concept: ${item.word} (${item.symbol})` }));
    }
    setSelectedTargetBlockId(null);
    setMathPickerOpen(false);
  };

  const insertNumberSequence = (count = 5) => {
    const selected = MATH_NUMBERS.slice(1, count + 1); // e.g. 1 to 5 or 1 to 10
    const newCards = selected.map((item, i) => ({
      id: `block-num-${Date.now()}-${i}`,
      block_type: 'card',
      title: `Number ${item.symbol}: ${item.word}`,
      symbol: item.symbol,
      word: item.word,
      translation: `${item.amharic} · ${item.dots}`,
      description: item.desc,
      audio_url: '',
    }));

    setContentBlocks((prev) => {
      if (prev.length === 1 && prev[0].block_type === 'card' && !prev[0].symbol && !prev[0].word) {
        return newCards;
      }
      return [...prev, ...newCards];
    });

    if (!info.title.trim()) {
      setInfo((prev) => ({ ...prev, title: `Counting Numbers 1 to ${count}` }));
    }
    setMathPickerOpen(false);
  };

  // ── Science & General Knowledge Card helper ──────────────────────────────
  const insertScienceCard = (item) => {
    const newCard = {
      id: `block-sci-${Date.now()}`,
      block_type: 'card',
      title: `${item.symbol} ${item.word}`,
      symbol: item.symbol,
      word: item.word,
      translation: item.amharic,
      description: item.desc || `General Knowledge: ${item.word}`,
      audio_url: '',
    };

    setContentBlocks((prev) => {
      if (selectedTargetBlockId) {
        return prev.map((b) => (b.id === selectedTargetBlockId ? { ...b, ...newCard, id: b.id } : b));
      }
      if (prev.length === 1 && prev[0].block_type === 'card' && !prev[0].symbol && !prev[0].word) {
        return [newCard];
      }
      return [...prev, newCard];
    });

    if (!info.title.trim()) {
      setInfo((prev) => ({ ...prev, title: `Learn About: ${item.word} (${item.symbol})` }));
    }
    setSelectedTargetBlockId(null);
    setSciencePickerOpen(false);
  };

  // ── Practice block helpers ───────────────────────────────────────────────
  const addPracticeBlock = (type) => {
    const id = `practice-${Date.now()}`;
    const base = { id, activity_type: type, title: '', instructions: 'Choose the correct answer', difficulty: 'beginner', estimated_time_minutes: '', max_score: 100 };
    if (['write_word', 'write_sentence', 'write_name'].includes(type)) {
      const kind = type.replace('write_', '');
      const label = kind === 'name' ? 'Name' : kind === 'word' ? 'Word' : 'Sentence';
      return setPracticeBlocks(prev => [...prev, {
        ...base, activity_type: 'writing', activity_mode: 'guided_writing', writing_kind: kind,
        title: kind === 'name' ? 'Write Your Name' : `Write a ${label}`,
        instructions: kind === 'name' ? 'Trace and write your name.' : `Trace and write the ${kind}.`, target_text: '',
      }]);
    }
    if (type === 'arrange_word' || type === 'arrange_sentence') {
      const sentence = type === 'arrange_sentence';
      return setPracticeBlocks(prev => [...prev, {
        ...base, activity_type: 'drag_and_drop', activity_mode: 'text_arranging',
        arrange_unit: sentence ? 'word' : 'character',
        title: sentence ? 'Arrange a Sentence' : 'Arrange a Word / Fidel',
        instructions: sentence ? 'Put the words in the right order.' : 'Put the letters in the right order.',
        target_text: '',
      }]);
    }
    if (type === 'matching')        return setPracticeBlocks(prev => [...prev, { ...base, title: 'Match the Pairs', pairs: [{ left: '', right: '' }, { left: '', right: '' }] }]);
    if (type === 'counting')        return setPracticeBlocks(prev => [...prev, { ...base, title: 'Count the Stars', instructions: 'Count the stars you see, then choose the right number.', prompt: 'How many stars do you see?', objects: [{ emoji: '⭐', word: 'star' }], min: 1, max: 5, rounds: 5, numeral_system: 'arabic' }]);
    if (type === 'multiple_choice') return setPracticeBlocks(prev => [...prev, { ...base, title: 'Practice Question', question: '', options: ['', '', '', ''], correct_answer: '' }]);
    if (type === 'true_false')      return setPracticeBlocks(prev => [...prev, { ...base, title: 'True or False', statement: '', correct_answer: 'true' }]);
    if (type === 'fill_in_the_blank') return setPracticeBlocks(prev => [...prev, { ...base, title: 'Complete the Sentence', sentence: 'The sun is [____].', blanks: [{ answer: 'bright', alternatives: [] }] }]);
    if (['reading', 'story_reading', 'writing', 'drawing', 'coloring', 'speaking', 'pronunciation'].includes(type)) return setPracticeBlocks(prev => [...prev, { ...base, title: ({ reading: 'Read and Respond', story_reading: 'Read a Story', writing: 'Written Response', drawing: 'Draw Your Answer', coloring: 'Color the Picture', speaking: 'Speak Your Answer', pronunciation: 'Say the Word' })[type], prompt: '', text: '', min_words: 0 }]);
    if (type === 'vocabulary_practice') return setPracticeBlocks(prev => [...prev, { ...base, title: 'Vocabulary Cards', words: [{ word: '', definition: '' }] }]);
    if (type === 'worksheet') return setPracticeBlocks(prev => [...prev, { ...base, title: 'Worksheet', worksheet_url: '' }]);
    if (type === 'puzzle') return setPracticeBlocks(prev => [...prev, { ...base, title: 'Puzzle Challenge', puzzle_type: 'puzzle', puzzle_data: '' }]);
    if (type === 'number_tracing') return setPracticeBlocks(prev => [...prev, { ...base, title: 'Trace the Numbers', trace_chars: ['1', '2', '3'] }]);
    if (type === 'drag_and_drop')   return setPracticeBlocks(prev => [...prev, { ...base, title: 'Put in Order', items: ['', '', ''], correct_order: ['', '', ''] }]);
    if (type === 'listening')       return setPracticeBlocks(prev => [...prev, { ...base, title: 'Listen & Pick', activity_type: 'listening', instructions: 'Tap the speaker, listen carefully, then pick the matching answer!', question: 'What did you hear?', audio_url: '', audio_sound: 'ሀ', options: ['ሀ', 'ሁ', 'ሂ', 'ሃ'], correct_answer: 'ሀ' }]);
    if (type === 'letter_tracing')  return setPracticeBlocks(prev => [...prev, { ...base, title: 'Write & Trace Sequence', activity_type: 'letter_tracing', instructions: 'Use your finger or mouse to trace each character carefully!', trace_chars: ['ሀ', 'ሁ', 'ሂ', 'ሃ', 'ሄ', 'ህ', 'ሆ'], trace_char: 'ሀ', guide_word: 'ሀገር', guide_sound: 'Ha' }]);
    if (type === 'math_ops')        return setPracticeBlocks(prev => [...prev, { ...base, title: 'Math Practice', activity_type: 'counting', instructions: 'Solve the math problem and pick the correct answer!', is_math_operation: true, operation_a: 3, operation_b: 2, operator: '+', item_emoji: '🍎', options: ['4', '5', '6', '7'], correct_answer: '5', problems: [{ id: `prob-${Date.now()}-1`, operation_a: 3, operation_b: 2, operator: '+', item_emoji: '🍎', options: ['4', '5', '6', '7'], correct_answer: '5', question: 'What is 3 + 2?' }] }]);
  };
  const removePracticeBlock = (id) => setPracticeBlocks(prev => prev.filter(p => p.id !== id));
  const updatePracticeBlock = (id, field, value) =>
    setPracticeBlocks(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p));
  const movePractice = (idx, dir) => setPracticeBlocks(prev => move(prev, idx, dir));

  // ── Build preview resources for Step 4 ──────────────────────────────────
  // Must match the shape BasicChildLessonExperience reads: resource.content.metadata etc.
  const buildPreviewResources = () => {
    const res = [];
    contentBlocks.forEach((b) => {
      if (b.block_type === 'fidel_family') {
        (b.forms || []).forEach((f, fIdx) => {
          res.push({
            id: `${b.id}-${fIdx}`,
            resource_type: 'material',
            title: `${f.symbol} (${f.order})`,
            description: `${b.family_name || b.title} - ${f.order} (${f.sound || ''})`,
            status: 'not_started',
            content: {
              material_type: 'other',
              metadata: {
                type: 'learning_card',
                card_type: 'fidel',
                symbol: f.symbol,
                word: f.word,
                translation: f.translation,
                audio_url: f.audio_url || '',
                family_base: b.family_base,
                order: f.order,
              },
              text_content: `${f.symbol} - ${f.word || ''} (${f.translation || ''})`,
            },
          });
        });
      } else if (b.block_type === 'card') {
        res.push({
          id: b.id, resource_type: 'material',
          title: b.title || 'Learning Card',
          description: b.description || '',
          status: 'not_started',
          content: {
            material_type: 'other',
            metadata: { type: 'learning_card', symbol: b.symbol, word: b.word, translation: b.translation, audio_url: b.audio_url },
            text_content: b.description || `${b.symbol || ''} - ${b.word || ''}`,
          },
        });
      } else if (b.block_type === 'sentence') {
        res.push({
          id: b.id, resource_type: 'material', title: b.title || 'Sentence Example',
          description: b.description || '', status: 'not_started',
          content: {
            material_type: 'other', text_content: b.sentence || '',
            metadata: { type: 'sentence_example', card_type: 'sentence', sentence: b.sentence || '', audio_url: b.audio_url || '' },
          },
        });
      } else if (b.block_type === 'text') {
        res.push({
          id: b.id, resource_type: 'material',
          title: b.title || 'Read Along',
          status: 'not_started',
          content: { material_type: 'document', text_content: b.content || '', metadata: { type: 'text_block' } },
        });
      } else if (b.block_type === 'audio') {
        res.push({
          id: b.id, resource_type: 'material',
          title: b.title || 'Listen & Speak',
          status: 'not_started',
          content: { material_type: 'audio', file_url: b.audio_url || '', text_content: b.transcript || '', metadata: { type: 'audio_block' } },
        });
      } else if (b.block_type === 'video') {
        const embedUrl = videoEmbedUrl(b.video_url);
        res.push({
          id: b.id, resource_type: 'video',
          title: b.title || 'Demonstration Video',
          status: 'not_started',
          content: { video_url: b.video_url || '', source_type: b.video_url?.includes('vimeo') ? 'vimeo' : b.video_url?.startsWith('/uploads/') ? 'upload' : 'youtube', thumbnail_url: b.thumbnail_url || '', duration_seconds: Number(b.duration_seconds) || null, completion_threshold: Number(b.completion_threshold) || 90, embed_url: embedUrl },
        });
      } else if (b.block_type === 'image') {
        res.push({
          id: b.id, resource_type: 'material',
          title: b.title || 'Illustration',
          description: b.caption || '',
          status: 'not_started',
          content: { material_type: 'image', file_url: b.file_url || '', text_content: b.caption || '', metadata: { type: 'image_block' } },
        });
      }
    });
    materialBlocks.forEach((material) => {
      if (!material.file_url) return;
      res.push({
        id: material.id, resource_type: 'material', title: material.title || 'Lesson Material',
        description: material.description || '', status: 'not_started',
        content: { material_type: material.type || 'pdf', file_url: material.file_url, text_content: material.description || '' },
      });
    });
    practiceBlocks.forEach((p) => {
      res.push({
        id: p.id, resource_type: 'activity',
        title: p.title || 'Fun Practice',
        status: 'not_started',
        content: {
          activity_type: p.activity_type,
          instructions: p.instructions || '',
          max_score: Number(p.max_score) || 100,
          activity_config: {
            activity_mode: p.activity_mode || '',
            writing_kind: p.writing_kind || '',
            arrange_unit: p.arrange_unit || '',
            target_text: p.target_text || '',
            sentence: p.sentence || '',
            target_name: p.target_name || '',
            question: p.question,
            prompt: p.prompt || '',
            statement: p.statement || '',
            blanks: p.blanks || [],
            text: p.text || '',
            min_words: p.min_words || 0,
            words: p.words || [],
            worksheet_url: p.worksheet_url || '',
            puzzle_type: p.puzzle_type || 'puzzle',
            puzzle_data: p.puzzle_data || '',
            objects: p.objects || [],
            min: p.min || 1,
            max: p.max || 5,
            rounds: p.rounds || 5,
            numeral_system: p.numeral_system || 'arabic',
            options: p.options,
            correct_answer: p.correct_answer,
            pairs: p.pairs,
            target_count: p.target_count,
            items: p.items,
            correct_order: p.correct_order,
            audio_url: p.audio_url || '',
            audio_sound: p.audio_sound || '',
            trace_char: p.trace_char || '',
            trace_chars: p.trace_chars || (p.trace_char ? [p.trace_char] : ['ሀ']),
            guide_word: p.guide_word || '',
            sound: p.guide_sound || p.sound || '',
            is_math_operation: p.is_math_operation || false,
            operation_a: p.operation_a,
            operation_b: p.operation_b,
            operator: p.operator || '+',
            item_emoji: p.item_emoji || '⭐',
            problems: p.problems || (p.is_math_operation ? [{
              operation_a: p.operation_a ?? 3,
              operation_b: p.operation_b ?? 2,
              operator: p.operator || '+',
              item_emoji: p.item_emoji || '🍎',
              options: p.options || ['4', '5', '6', '7'],
              correct_answer: p.correct_answer || '5',
              question: p.question || `What is ${p.operation_a ?? 3} ${p.operator || '+'} ${p.operation_b ?? 2}?`,
            }] : []),
          },
        },
      });
    });
    return res;
  };

  // ── Save & Publish ───────────────────────────────────────────────────────
  const handleSaveAndPublish = async () => {
    setError('');
    setPartialSavedLessonId(null);
    if (!info.course_id) { setError('Please select a course.'); setStep(1); return; }
    if (!info.title.trim()) { setError('Please provide a lesson title.'); setStep(1); return; }
    const invalidVideo = contentBlocks.find((block) => block.block_type === 'video' && block.video_url?.trim() &&
      (Number(block.completion_threshold ?? 90) < 50 || Number(block.completion_threshold ?? 90) > 100 ||
        (block.duration_seconds && Number(block.duration_seconds) <= 0)));
    if (invalidVideo) { setError('Video completion threshold must be 50–100%, and video length must be greater than zero.'); setStep(2); return; }
    const invalidPractice = practiceBlocks.find((p) => {
      if (p.activity_type === 'drag_and_drop' && p.activity_mode !== 'text_arranging') {
        const configuredItems = (p.items || []).map((item) => String(item || '').trim()).filter(Boolean);
        const configuredOrder = (p.correct_order || []).map((item) => String(item || '').trim()).filter(Boolean);
        const items = configuredItems.length ? configuredItems : configuredOrder;
        const order = configuredOrder.length ? configuredOrder : items;
        const sortedItems = [...items].sort();
        const sortedOrder = [...(order.length ? order : items)].sort();
        return items.length < 2 || sortedItems.join('\u0000') !== sortedOrder.join('\u0000');
      }
      if (p.activity_type === 'counting') return !(p.objects || []).some((item) => item.emoji || item.image_url || item.word) || Number(p.min) < 1 || Number(p.max) < Number(p.min) || Number(p.rounds) < 3;
      if (p.activity_type === 'multiple_choice') return !String(p.question || '').trim() || (p.options || []).filter(Boolean).length < 2 || !p.correct_answer || !(p.options || []).includes(p.correct_answer);
      if (p.activity_type === 'true_false') return !String(p.statement || '').trim() || !['true', 'false'].includes(p.correct_answer);
      if (p.activity_type === 'fill_in_the_blank') return (String(p.sentence || '').match(/\[____\]/g) || []).length !== (p.blanks || []).length || !(p.blanks || []).length || (p.blanks || []).some((blank) => !String(blank.answer || '').trim());
      if (p.activity_type === 'vocabulary_practice') return !(p.words || []).length || p.words.some((item) => !String(item.word || '').trim() || !String(item.definition || '').trim());
      if (p.activity_type === 'worksheet') return !String(p.worksheet_url || '').trim();
      if (p.activity_type === 'puzzle') return !String(p.puzzle_data || '').trim();
      if (['reading', 'story_reading', 'writing', 'drawing', 'coloring', 'speaking', 'pronunciation'].includes(p.activity_type)) return !(['reading', 'story_reading'].includes(p.activity_type) ? String(p.text || '').trim() : String(p.prompt || '').trim());
      if (p.activity_type === 'number_tracing') return !(p.trace_chars || []).length;
      return false;
    });
    if (invalidPractice) {
      const hint = invalidPractice.activity_type === 'drag_and_drop'
        ? ' Add at least two items and make sure the correct order contains those same items.'
        : '';
      setError(`Please complete the ${invalidPractice.title || invalidPractice.activity_type.replace(/_/g, ' ')} activity settings before saving.${hint}`);
      setStep(4);
      return;
    }
    if (contentBlocks.some((block) => block.block_type === 'sentence' && !String(block.sentence || '').trim())) {
      setError('Write the sentence for each Sentence + Audio learning card.'); setStep(2); return;
    }
    if (practiceBlocks.some((p) => (p.activity_mode === 'text_arranging' || (p.activity_mode === 'guided_writing' && p.writing_kind !== 'name')) && !String(p.target_text || '').trim())) {
      setError('Enter the word, sentence, or name for each writing or arranging activity.'); setStep(3); return;
    }
    if (practiceBlocks.some((p) => p.activity_mode === 'text_arranging' && (p.arrange_unit === 'word'
      ? String(p.target_text || '').trim().split(/\s+/).filter(Boolean).length
      : Array.from(String(p.target_text || '').replace(/\s/g, '')).length) < 2)) {
      setError('Enter at least two words or characters to arrange.'); setStep(3); return;
    }
    setSaving(true);
    let createdLesson = null;
    try {
      let lesson;
      if (initialLessonId) {
        const { data } = await axiosClient.put(`/lessons/${initialLessonId}`, {
          title: info.title.trim(),
          description: info.description.trim() || null,
          learning_objectives: info.learning_objectives.trim() || null,
          estimated_duration_minutes: Number(info.estimated_duration_minutes) || 15,
        });
        lesson = data.lesson;
        await axiosClient.patch(`/lessons/${initialLessonId}/status`, { status });
      } else {
        const { data } = await axiosClient.post(`/courses/${info.course_id}/lessons`, {
        title: info.title.trim(),
        description: info.description.trim() || null,
        learning_objectives: info.learning_objectives.trim() || null,
        prerequisites: info.prerequisites.trim() || null,
        teacher_notes: info.teacher_notes.trim() || null,
        instructions: info.instructions.trim() || null,
        estimated_duration_minutes: Number(info.estimated_duration_minutes) || 15,
        order_index: Number(info.order_index) || 0,
        status,
        difficulty_level: info.difficulty_level,
      });
        lesson = data.lesson;
        createdLesson = lesson;
      }

      const savedResourceKeys = [];
      const retained = { materials: new Set(), videos: new Set(), activities: new Set() };

      // 2. Create content blocks
      for (const b of contentBlocks) {
        if (b.block_type === 'fidel_family') {
          for (const f of (b.forms || [])) {
            const payload = {
              title: `${f.symbol} (${f.order}) - የ${b.family_base} ቤተሰብ`,
              description: `${b.family_name || b.title} - ${f.order} (${f.sound || ''})`,
              type: 'other',
              content: `${f.symbol} - ${f.word || ''} (${f.translation || ''})`,
              file_url: f.audio_url || null,
              metadata: {
                type: 'learning_card',
                card_type: 'fidel',
                symbol: f.symbol,
                word: f.word,
                translation: f.translation,
                audio_url: f.audio_url || '',
                family_base: b.family_base,
                order: f.order,
              },
            };
            const { data } = b.material_id
              ? await axiosClient.patch(`/materials/${b.material_id}`, payload)
              : await axiosClient.post(`/lessons/${lesson.id}/materials`, payload);
            const id = String(data.material?.id || b.material_id);
            retained.materials.add(id);
            savedResourceKeys.push(`material:${id}`);
          }
        } else if (b.block_type === 'video') {
          if (!b.video_url?.trim()) continue;
          const payload = {
            title: b.title.trim() || 'Video Lesson',
            video_url: b.video_url.trim(),
            description: b.instructions || null,
            thumbnail_url: b.thumbnail_url || null,
            duration_seconds: b.duration_seconds ? Number(b.duration_seconds) : null,
            completion_threshold: b.completion_threshold === '' || b.completion_threshold === undefined ? 90 : Number(b.completion_threshold),
            source_type: b.video_url.includes('youtube') || b.video_url.includes('youtu.be') ? 'youtube'
              : b.video_url.includes('vimeo') ? 'vimeo' : 'upload',
          };
          const { data } = b.video_id
            ? await axiosClient.patch(`/videos/${b.video_id}`, payload)
            : await axiosClient.post(`/lessons/${lesson.id}/videos`, payload);
          const id = String(data.video?.id || b.video_id);
          retained.videos.add(id);
          savedResourceKeys.push(`video:${id}`);
        } else {
          const payload = {
            title: b.title.trim() || (b.block_type === 'card' ? `Card: ${b.symbol || b.word}` : b.block_type === 'sentence' ? 'Sentence Example' : b.block_type),
            description: b.description || b.caption || b.transcript || null,
            type: ['card', 'sentence'].includes(b.block_type) ? 'other' : b.block_type === 'text' ? 'document' : b.block_type,
            content: b.block_type === 'text' ? (b.content || '') : b.block_type === 'audio' ? (b.transcript || '') : b.block_type === 'sentence' ? (b.sentence || '') : null,
            file_url: b.audio_url || b.file_url || null,
            metadata: b.block_type === 'sentence'
              ? { ...(b.original_metadata || {}), type: 'sentence_example', card_type: 'sentence', sentence: b.sentence || '', audio_url: b.audio_url || '' }
              : b.block_type === 'card'
              ? { ...(b.original_metadata || {}), type: 'learning_card', symbol: b.symbol, word: b.word, translation: b.translation, audio_url: b.audio_url }
              : { type: `${b.block_type}_block` },
          };
          const { data } = b.material_id
            ? await axiosClient.patch(`/materials/${b.material_id}`, payload)
            : await axiosClient.post(`/lessons/${lesson.id}/materials`, payload);
          const id = String(data.material?.id || b.material_id);
          retained.materials.add(id);
          savedResourceKeys.push(`material:${id}`);
        }
      }

      // 3. Save attached materials and files
      for (const material of materialBlocks) {
        if (!material.title.trim() || !material.file_url.trim()) continue;
        await axiosClient.post(`/lessons/${lesson.id}/materials`, {
          title: material.title.trim(),
          description: material.description.trim() || null,
          type: material.type,
          file_url: material.file_url.trim(),
        });
      }

      // 4. Create practice activities
      for (const p of practiceBlocks) {
        const orderedItems = (p.items || []).map((item) => String(item || '').trim()).filter(Boolean);
        const configuredOrder = (p.correct_order || []).map((item) => String(item || '').trim()).filter(Boolean);
        const arrangedSequence = p.activity_mode === 'text_arranging'
          ? (p.arrange_unit === 'word'
            ? String(p.target_text || '').trim().split(/\s+/).filter(Boolean)
            : Array.from(String(p.target_text || '').replace(/\s/g, '')))
          : [];
        const finalItems = arrangedSequence.length >= 2
          ? arrangedSequence
          : (orderedItems.length ? orderedItems : configuredOrder);
        const finalOrder = arrangedSequence.length >= 2 ? arrangedSequence : (configuredOrder.length ? configuredOrder : finalItems);
        const config = {
          activity_mode: p.activity_mode || '',
          writing_kind: p.writing_kind || '',
          arrange_unit: p.arrange_unit || '',
          target_text: p.target_text || '',
          sentence: p.sentence || '',
          target_name: p.target_name || '',
          question: p.question || p.instructions,
          prompt: p.prompt || '',
          statement: p.statement || '',
          blanks: p.blanks || [],
          text: p.text || '',
          min_words: Number(p.min_words) || 0,
          words: p.words || [],
          worksheet_url: p.worksheet_url || '',
          puzzle_type: p.puzzle_type || 'puzzle',
          puzzle_data: p.puzzle_data || '',
          objects: p.objects || [],
          min: Number(p.min) || 1,
          max: Number(p.max) || 5,
          rounds: Number(p.rounds) || 5,
          numeral_system: p.numeral_system || 'arabic',
          options: p.options || [],
          correct_answer: p.correct_answer,
          pairs: p.pairs || [],
          target_count: p.target_count || 1,
          items: finalItems,
          correct_order: finalOrder,
          audio_url: p.audio_url || '',
          audio_sound: p.audio_sound || '',
          trace_char: p.trace_char || '',
          trace_chars: p.trace_chars || (p.trace_char ? [p.trace_char] : ['ሀ']),
          guide_word: p.guide_word || '',
          sound: p.guide_sound || p.sound || '',
          is_math_operation: p.is_math_operation || false,
          operation_a: p.operation_a,
          operation_b: p.operation_b,
          operator: p.operator || '+',
          item_emoji: p.item_emoji || '⭐',
          problems: p.problems || (p.is_math_operation ? [{
            operation_a: p.operation_a ?? 3,
            operation_b: p.operation_b ?? 2,
            operator: p.operator || '+',
            item_emoji: p.item_emoji || '🍎',
            options: p.options || ['4', '5', '6', '7'],
            correct_answer: p.correct_answer || '5',
            question: p.question || `What is ${p.operation_a ?? 3} ${p.operator || '+'} ${p.operation_b ?? 2}?`,
          }] : []),
        };
        const payload = {
          title: p.title.trim() || 'Fun Practice',
          activity_type: p.activity_type,
          instructions: p.instructions || 'Follow the instructions to complete the exercise',
          activity_config: { ...(p.original_config || {}), ...config },
          curriculum_objective_id: p.curriculum_objective_id || null,
          max_score: Number(p.max_score) || 100,
          difficulty: p.difficulty || 'beginner',
          estimated_time_minutes: p.estimated_time_minutes ? Number(p.estimated_time_minutes) : null,
          requires_upload: ['drawing', 'coloring', 'speaking', 'pronunciation', 'worksheet'].includes(p.activity_type),
          auto_gradable: !['writing', 'drawing', 'coloring', 'speaking', 'pronunciation', 'reading', 'story_reading', 'worksheet', 'puzzle'].includes(p.activity_type),
          status: 'active',
        };
        const { data } = p.activity_id
          ? await axiosClient.put(`/activities/${p.activity_id}`, payload)
          : await axiosClient.post(`/lessons/${lesson.id}/activities`, payload);
        const id = String(data.activity?.id || p.activity_id);
        retained.activities.add(id);
        savedResourceKeys.push(`activity:${id}`);
      }

      if (initialLessonId) {
        for (const id of originalIds.current.materials) if (!retained.materials.has(id)) await axiosClient.patch(`/materials/${id}/status`, { status: 'inactive' });
        for (const id of originalIds.current.videos) if (!retained.videos.has(id)) await axiosClient.patch(`/videos/${id}/status`, { status: 'inactive' });
        for (const id of originalIds.current.activities) if (!retained.activities.has(id)) await axiosClient.patch(`/activities/${id}/status`, { status: 'inactive' });

        const { data } = await axiosClient.get(`/lessons/${lesson.id}`);
        const resources = data.resources || [];
        const byKey = new Map(resources.map(r => [`${r.resource_type}:${r.resource_id}`, r]));
        const ordered = [...savedResourceKeys, ...resources
          .filter(r => r.resource_type === 'quiz' && !savedResourceKeys.includes(`${r.resource_type}:${r.resource_id}`))
          .map(r => `${r.resource_type}:${r.resource_id}`)];
        const resourceRows = ordered.map((key, i) => byKey.get(key) ? { id: byKey.get(key).id, display_order: i } : null).filter(Boolean);
        if (resourceRows.length) await axiosClient.post(`/instructor/lessons/${lesson.id}/resources/reorder`, { resources: resourceRows });
      }

      if (quiz.title.trim() && quiz.questions.length > 0) {
        const quizPayload = {
          title: quiz.title.trim(),
          description: quiz.description.trim() || null,
          instructions: quiz.instructions.trim() || null,
          time_limit_seconds: quiz.time_limit_minutes ? Math.round(Number(quiz.time_limit_minutes) * 60) : null,
          attempt_limit: Number(quiz.attempt_limit) || 1,
          passing_score: quiz.passing_score === '' ? null : Number(quiz.passing_score),
          max_score: quiz.max_score === '' ? null : Number(quiz.max_score),
          shuffle_questions: quiz.shuffle_questions,
          show_result_immediately: quiz.show_result_immediately,
          status: status === 'inactive' ? 'inactive' : quiz.status,
        };
        let quizId = quiz.id;
        if (quizId) {
          await axiosClient.put(`/quizzes/${quizId}`, quizPayload);
        } else {
          const { data: quizData } = await axiosClient.post(`/lessons/${lesson.id}/quizzes`, quizPayload);
          quizId = quizData.quiz.id;
        }
        await axiosClient.put(`/quizzes/${quizId}/questions`, {
          questions: quiz.questions.map((q) => ({
            question_text: q.question_text,
            question_type: q.question_type,
            options: q.options || undefined,
            correct_answer: q.correct_answer,
            points: Number(q.points) || 1,
            explanation: q.explanation || null,
            question_config: q.media_url ? { media_url: q.media_url } : null,
          })),
        });
      }

      navigate(`/instructor/courses/${lesson.course_id}/lessons/${lesson.id}`);
    } catch (err) {
      const existingLessonId = err.response?.data?.lesson_id;
      if (createdLesson?.id) {
        setPartialSavedLessonId(createdLesson.id);
        setError('The lesson was created, but some of its content did not save. Open the saved lesson to finish editing it.');
      } else if (existingLessonId) {
        setPartialSavedLessonId(existingLessonId);
        setError(err.response?.data?.error || 'This lesson already exists in the course. Open it to edit.');
      } else {
        setError(err.response?.data?.error || 'Failed to save lesson and content');
      }
      setSaving(false);
    }
  };

  if (loadingLesson) {
    return <div className="max-w-5xl mx-auto my-6 rounded-2xl bg-white p-10 text-center font-semibold text-slate-600">Loading guided lesson…</div>;
  }

  // ── Shared nav buttons ───────────────────────────────────────────────────
  const NavBack = ({ to, label = 'Back' }) => (
    <button onClick={() => setStep(to)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 transition">
      <MdArrowBack /> {label}
    </button>
  );
  const NavNext = ({ to, label = 'Next', validate }) => (
    <button onClick={() => { if (validate) { const err = validate(); if (err) { setError(err); return; } } setError(''); setStep(to); }}
      className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-orange-500 to-amber-500 text-white font-black rounded-xl shadow hover:scale-105 transition">
      <span>{label}</span> <MdArrowForward />
    </button>
  );

  const courseTitle = (selectedCourse?.title || selectedCourse?.course_title || '').toLowerCase();
  const subjectName = (selectedCourse?.subject_name || '').toLowerCase();
  const isAmharicCourse = subjectName.includes('amh') || courseTitle.includes('amh') || courseTitle.includes('ፊደል');
  const isEnglishCourse = subjectName.includes('eng') || courseTitle.includes('eng');
  const isMathCourse = subjectName.includes('math') || courseTitle.includes('math') || courseTitle.includes('ሂሳብ');
  const isScienceCourse = subjectName.includes('sci') || courseTitle.includes('sci') || subjectName.includes('social') || courseTitle.includes('አካባቢ');

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden max-w-5xl mx-auto my-6">
      {/* Header / Stepper */}
      <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-block bg-white/20 backdrop-blur-sm px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider mb-2">
              Guided Lesson Builder · All Grade Levels
            </span>
            <h2 className="text-2xl sm:text-3xl font-black drop-shadow-sm">{initialLessonId ? 'Edit Interactive Child Lesson' : 'Create an Interactive Child Lesson'}</h2>
            <p className="text-white/90 text-sm mt-1">{initialLessonId ? 'Update this lesson’s cards, videos, and practice activities.' : 'Build a visual learning experience step by step.'}</p>
          </div>
          {onCancel && (
            <button onClick={onCancel} className="px-4 py-2 bg-white/20 hover:bg-white/30 rounded-xl font-bold text-sm backdrop-blur transition">
              Cancel
            </button>
          )}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-2 text-center text-[10px] font-bold sm:grid-cols-4 lg:grid-cols-7">
          {[
            { n: 1, label: '1 · Info' },
            { n: 2, label: '2 · Learning Content' },
            { n: 3, label: '3 · Materials & Files' },
            { n: 4, label: '4 · Activities & Practice' },
            { n: 5, label: '5 · Quizzes & Checks' },
            { n: 6, label: '6 · Preview' },
            { n: 7, label: '7 · Publish' },
          ].map((s) => (
            <button key={s.n} onClick={() => setStep(s.n)}
              className={`py-2 rounded-xl transition flex flex-col items-center gap-1 ${step === s.n ? 'bg-white text-orange-600 shadow-lg font-black scale-105' : step > s.n ? 'bg-white/30 text-white hover:bg-white/40' : 'bg-black/10 text-white/60 hover:bg-black/20'}`}>
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="m-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold flex items-center justify-between">
          <span>{error}{partialSavedLessonId && <button type="button" onClick={() => navigate(`/instructor/lessons/${partialSavedLessonId}/edit`)} className="ml-2 font-black underline">Open lesson editor</button>}</span>
          <button onClick={() => setError('')} className="text-xs uppercase font-bold underline">Dismiss</button>
        </div>
      )}

      {/* ── STEP 1: LESSON INFO ─────────────────────────────────────────── */}
      {step === 1 && (
        <div className="p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-xl font-black text-slate-800">Step 1: Lesson Details</h3>
            <p className="text-sm text-slate-500 mt-1">Assign this lesson to a course and set its basic information.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Assigned Course *</label>
              <select
                value={info.course_id}
                onChange={(e) => setInfo({ ...info, course_id: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-orange-400 focus:outline-none"
              >
                {courses.map((c) => (
                  <option key={c.course_id} value={c.course_id}>
                    {c.course_title} ({c.grade_level_name || 'Visual Level'})
                  </option>
                ))}
              </select>
              {selectedCourse && (
                <p className="text-xs text-orange-600 font-semibold mt-1">
                  {selectedCourse.grade_level_name || 'Basic Tier'} · {selectedCourse.subject_name || 'Core'}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Lesson Order / Sequence</label>
              <input type="number" min="0" value={info.order_index}
                onChange={(e) => setInfo({ ...info, order_index: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm font-semibold focus:ring-2 focus:ring-orange-400 focus:outline-none"
                placeholder="0" />
              <p className="text-xs text-slate-400">Position in the course (0 = first)</p>
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Lesson Title *</label>
              <input type="text" value={info.title}
                onChange={(e) => setInfo({ ...info, title: e.target.value })}
                placeholder="e.g. Counting 1 to 5 · Amharic Fidel ሀ ቤተሰብ · English Alphabet A"
                className="w-full rounded-xl border border-slate-300 p-3 text-base font-bold text-slate-800 focus:ring-2 focus:ring-orange-400 focus:outline-none" />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Child-Friendly Description</label>
              <textarea rows={2} value={info.description}
                onChange={(e) => setInfo({ ...info, description: e.target.value })}
                placeholder="A warm, encouraging welcome for young learners..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-700 focus:ring-2 focus:ring-orange-400 focus:outline-none" />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Learning Objectives</label>
              <input type="text" value={info.learning_objectives}
                onChange={(e) => setInfo({ ...info, learning_objectives: e.target.value })}
                placeholder="e.g. Recognize and pronounce ሀ, count up to 5 items"
                className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-700 focus:ring-2 focus:ring-orange-400 focus:outline-none" />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Prerequisites</label>
              <textarea rows={2} value={info.prerequisites} onChange={(e) => setInfo({ ...info, prerequisites: e.target.value })}
                placeholder="What should students know before starting? (optional)"
                className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-700 focus:ring-2 focus:ring-orange-400 focus:outline-none" />
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Teacher Notes</label>
              <textarea rows={2} value={info.teacher_notes} onChange={(e) => setInfo({ ...info, teacher_notes: e.target.value })}
                placeholder="Private planning notes for the instructor (optional)"
                className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-700 focus:ring-2 focus:ring-orange-400 focus:outline-none" />
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Lesson Instructions</label>
              <textarea rows={3} value={info.instructions} onChange={(e) => setInfo({ ...info, instructions: e.target.value })}
                placeholder="Step-by-step instructions for delivering this lesson (optional)"
                className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-700 focus:ring-2 focus:ring-orange-400 focus:outline-none" />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Duration (minutes)</label>
              <input type="number" min="1" value={info.estimated_duration_minutes}
                onChange={(e) => setInfo({ ...info, estimated_duration_minutes: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm font-semibold focus:ring-2 focus:ring-orange-400 focus:outline-none" />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Difficulty</label>
              <select value={info.difficulty_level} onChange={(e) => setInfo({ ...info, difficulty_level: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm font-semibold focus:ring-2 focus:ring-orange-400 focus:outline-none">
                <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <NavNext to={2} label="Next: Add Learning Content"
              validate={() => !info.title.trim() ? 'Please fill in the lesson title' : !info.course_id ? 'Please select a course' : null} />
          </div>
        </div>
      )}

      {/* ── STEP 2: CONTENT BLOCKS ──────────────────────────────────────── */}
      {step === 2 && (
        <div className="p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-black text-slate-800">Step 2: Add Learning Content</h3>
              <p className="text-sm text-slate-500 mt-1">Choose blocks below. The child sees them in this exact order. Reorder with ↑↓.</p>
            </div>
            <span className="text-xs font-bold bg-orange-100 text-orange-800 px-3 py-1.5 rounded-full">{contentBlocks.length} Block{contentBlocks.length !== 1 ? 's' : ''}</span>
          </div>

          {/* Block type picker with Subject-Aware Studios */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
                  <span>➕ Add Learning Content:</span>
                  {selectedCourse?.title && (
                    <span className="text-[10px] font-bold text-slate-500 normal-case bg-slate-200/70 px-2 py-0.5 rounded-md">
                      Course: {selectedCourse.title}
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500">Pick standard blocks or launch quick subject card generators:</p>
              </div>

              {/* 4 Quick Subject Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {/* 1. Amharic Fidel Family */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTargetBlockId(null);
                    setFidelPickerOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black shadow-xs transition hover:scale-102 ${
                    isAmharicCourse
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white ring-2 ring-amber-300 shadow-md'
                      : 'bg-amber-100/90 text-amber-900 hover:bg-amber-200 border border-amber-300'
                  }`}
                  title="Insert full 7-order Amharic Fidel family as one unified card"
                >
                  <MdAutoAwesome className="text-sm" />
                  <span>Insert Fidel Family (ሀ, ሁ, ሂ...)</span>
                  {isAmharicCourse && <span className="bg-white/30 text-[9px] px-1.5 py-0.5 rounded-full font-extrabold uppercase">Subject Best</span>}
                </button>

                {/* 2. English Alphabet */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTargetBlockId(null);
                    setEnglishPickerOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black shadow-xs transition hover:scale-102 ${
                    isEnglishCourse
                      ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white ring-2 ring-indigo-300 shadow-md'
                      : 'bg-indigo-50 text-indigo-900 hover:bg-indigo-100 border border-indigo-200'
                  }`}
                  title="Insert English Alphabet cards A-Z"
                >
                  <span>🔤</span>
                  <span>Insert English Letter (A–Z)</span>
                  {isEnglishCourse && <span className="bg-white/30 text-[9px] px-1.5 py-0.5 rounded-full font-extrabold uppercase">Subject Best</span>}
                </button>

                {/* 3. Numbers & Mathematics */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTargetBlockId(null);
                    setMathPickerOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black shadow-xs transition hover:scale-102 ${
                    isMathCourse
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white ring-2 ring-emerald-300 shadow-md'
                      : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border border-emerald-200'
                  }`}
                  title="Insert Number (0-20), Shapes, or Math Operations"
                >
                  <span>🔢</span>
                  <span>Insert Number & Math</span>
                  {isMathCourse && <span className="bg-white/30 text-[9px] px-1.5 py-0.5 rounded-full font-extrabold uppercase">Subject Best</span>}
                </button>

                {/* 4. Science & General Knowledge */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTargetBlockId(null);
                    setSciencePickerOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black shadow-xs transition hover:scale-102 ${
                    isScienceCourse
                      ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white ring-2 ring-purple-300 shadow-md'
                      : 'bg-purple-50 text-purple-900 hover:bg-purple-100 border border-purple-200'
                  }`}
                  title="Insert Colors, Animals, Body Parts, or Everyday Nature cards"
                >
                  <span>🌍</span>
                  <span>Insert Science & GK</span>
                  {isScienceCourse && <span className="bg-white/30 text-[9px] px-1.5 py-0.5 rounded-full font-extrabold uppercase">Subject Best</span>}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-1">
              {CONTENT_TYPES.map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.id} onClick={() => addContentBlock(t.id)}
                    className="flex flex-col items-center text-center p-3 rounded-xl bg-white border border-slate-200 hover:border-orange-400 hover:bg-orange-50/50 shadow-xs transition group">
                    <Icon className="text-2xl text-orange-500 group-hover:scale-110 transition" />
                    <span className="text-xs font-extrabold text-slate-800 mt-1">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {contentBlocks.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 p-10 text-center text-slate-400">
              <p className="text-4xl mb-2">📚</p>
              <p className="font-semibold">Add at least one content block above to build the lesson.</p>
            </div>
          )}

          <div className="space-y-4">
            {contentBlocks.map((b, idx) => (
              <div key={b.id} className="rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm space-y-4">
                {/* Block header */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-orange-500 text-white text-xs font-black flex items-center justify-center">{idx + 1}</span>
                    <span className="text-xs font-black uppercase tracking-wider text-orange-600 bg-orange-50 px-2.5 py-1 rounded-md">{b.block_type.toUpperCase()}</span>
                    <input type="text" value={b.title}
                      onChange={(e) => updateContentBlock(b.id, 'title', e.target.value)}
                      placeholder="Block title..."
                      className="font-bold text-slate-800 text-sm border-b border-dashed border-slate-300 focus:outline-none focus:border-orange-500 px-1" />
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => moveContent(idx, -1)} disabled={idx === 0} className="p-1 rounded hover:bg-slate-100 disabled:opacity-30" title="Move up"><MdArrowUpward /></button>
                    <button onClick={() => moveContent(idx, 1)} disabled={idx === contentBlocks.length - 1} className="p-1 rounded hover:bg-slate-100 disabled:opacity-30" title="Move down"><MdArrowDownward /></button>
                    <button onClick={() => removeContentBlock(b.id)} className="text-rose-500 hover:text-rose-700 p-1 rounded hover:bg-rose-50" title="Remove"><MdDelete className="text-lg" /></button>
                  </div>
                </div>

                {/* ── UNIFIED FIDEL FAMILY BLOCK (All 7 Forms in 1 Card!) ── */}
                {b.block_type === 'fidel_family' && (
                  <div className="space-y-4 bg-gradient-to-br from-amber-50/90 to-orange-50/70 p-5 rounded-2xl border-2 border-amber-300 shadow-xs">
                    {/* Header of Fidel Family block */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/80 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="text-3xl font-black text-amber-600 bg-white px-3 py-1.5 rounded-xl border border-amber-200 shadow-xs">
                          {b.family_base}
                        </span>
                        <div>
                          <h4 className="text-sm font-black text-amber-950 flex items-center gap-2">
                            <span>የ{b.family_base} ቤተሰብ ({b.family_name})</span>
                            <span className="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full border border-amber-300">
                              Complete 7 Forms
                            </span>
                          </h4>
                          <p className="text-xs text-amber-800 mt-0.5">
                            All 7 phonetic orders are unified in this single card. Children learn the full family rhythm without clutter!
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleFidelFamilyViewMode(b.id)}
                          className="text-xs font-bold px-3 py-1.5 bg-white border border-amber-300 text-amber-900 rounded-xl hover:bg-amber-100/70 transition shadow-xs"
                        >
                          {b.viewMode === 'grid' ? '📑 Switch to Tab View' : '▦ View All 7 in Grid'}
                        </button>
                        <button
                          type="button"
                          onClick={() => unpackFidelFamilyToIndividualCards(b.id)}
                          className="text-xs font-bold px-2.5 py-1.5 text-amber-700 hover:text-amber-950 hover:underline"
                          title="Split into 7 separate card blocks if you prefer"
                        >
                          Unpack to 7 Blocks
                        </button>
                      </div>
                    </div>

                    {/* The 7-Family Horizontal Strip / Tabs */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                        <span>Click a letter below to inspect & edit:</span>
                        <span>
                          Active: <strong>{b.forms?.[b.activeFormIndex || 0]?.symbol}</strong> ({b.forms?.[b.activeFormIndex || 0]?.order} - {b.forms?.[b.activeFormIndex || 0]?.sound})
                        </span>
                      </div>

                      <div className="grid grid-cols-7 gap-1.5 p-2 bg-white/90 rounded-2xl border border-amber-200 shadow-inner">
                        {(b.forms || []).map((f, fIdx) => {
                          const isActive = (b.activeFormIndex || 0) === fIdx;
                          return (
                            <button
                              key={f.symbol}
                              type="button"
                              onClick={() => setFidelFamilyActiveIndex(b.id, fIdx)}
                              className={`py-2 px-1 rounded-xl text-center transition flex flex-col items-center justify-center relative ${
                                isActive
                                  ? 'bg-amber-500 text-white shadow-md ring-2 ring-amber-300 scale-102'
                                  : 'bg-amber-50/60 hover:bg-amber-100 text-slate-800 border border-amber-200/70'
                              }`}
                            >
                              <span className={`text-[10px] font-black uppercase ${isActive ? 'text-amber-100' : 'text-amber-700'}`}>
                                {fIdx + 1}. {f.order}
                              </span>
                              <span className="text-2xl font-black my-0.5">{f.symbol}</span>
                              <span className={`text-[10px] truncate max-w-full font-medium ${isActive ? 'text-amber-100' : 'text-slate-500'}`}>
                                {f.word || f.sound}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Active Form Detail Editor (Tab View) */}
                    {b.viewMode !== 'grid' && (() => {
                      const activeIdx = b.activeFormIndex || 0;
                      const activeForm = b.forms?.[activeIdx] || b.forms?.[0] || {};
                      return (
                        <div className="bg-white rounded-2xl p-4 border border-amber-200 shadow-xs space-y-4">
                          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <span className="text-xs font-black text-amber-900 uppercase tracking-wide">
                              Editing Form #{activeIdx + 1}: {activeForm.order} ({activeForm.sound})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (activeForm.audio_url) {
                                  const a = new Audio(resolveFileUrl(activeForm.audio_url));
                                  a.play().catch(() => speakWord(`${activeForm.symbol}. ${activeForm.word || ''}`));
                                } else {
                                  speakWord(`${activeForm.symbol}. ${activeForm.word || ''}`);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                            >
                              <span>🔊</span> Test Pronunciation
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                              <label className="text-xs font-bold text-amber-900 block mb-1">Fidel Symbol</label>
                              <input
                                type="text"
                                value={activeForm.symbol || ''}
                                onChange={(e) => updateFidelFamilyForm(b.id, activeIdx, 'symbol', e.target.value)}
                                className="w-full text-center text-3xl font-black rounded-lg border border-amber-300 p-2 bg-amber-50/30 text-slate-900"
                              />
                            </div>

                            <div>
                              <label className="text-xs font-bold text-amber-900 block mb-1">Example Word (Spoken)</label>
                              <input
                                type="text"
                                value={activeForm.word || ''}
                                onChange={(e) => updateFidelFamilyForm(b.id, activeIdx, 'word', e.target.value)}
                                placeholder="e.g. ሀገር"
                                className="w-full font-bold rounded-lg border border-amber-300 p-2 bg-white text-sm"
                              />
                              <label className="text-xs font-bold text-amber-900 block mt-2 mb-1">Meaning / Translation</label>
                              <input
                                type="text"
                                value={activeForm.translation || ''}
                                onChange={(e) => updateFidelFamilyForm(b.id, activeIdx, 'translation', e.target.value)}
                                placeholder="e.g. Country / Motherland"
                                className="w-full rounded-lg border border-amber-300 p-2 bg-white text-xs"
                              />
                            </div>

                            <div className="sm:col-span-1">
                              <VoiceAudioControl
                                audioUrl={activeForm.audio_url || ''}
                                onAudioChange={(url) => updateFidelFamilyForm(b.id, activeIdx, 'audio_url', url)}
                                symbol={activeForm.symbol}
                                word={activeForm.word}
                                orderName={`${activeForm.order} (${activeForm.sound})`}
                                fallbackSpeak={() => speakWord(`${activeForm.symbol}. ${activeForm.word || ''}`)}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* All 7 Grid View Mode - Direct Voice Recording / URL for every order (ሀ to ሆ) */}
                    {b.viewMode === 'grid' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-7 gap-2">
                        {(b.forms || []).map((f, fIdx) => (
                          <div key={f.symbol} className="bg-white rounded-xl p-2.5 border border-amber-200 text-center shadow-xs space-y-1.5 flex flex-col justify-between">
                            <div className="space-y-1">
                              <span className="text-[10px] font-black uppercase text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded block">
                                {fIdx + 1}. {f.order}
                              </span>
                              <input
                                type="text"
                                value={f.symbol}
                                onChange={(e) => updateFidelFamilyForm(b.id, fIdx, 'symbol', e.target.value)}
                                className="w-full text-center text-2xl font-black rounded border border-amber-300 py-0.5 bg-amber-50/20"
                              />
                              <input
                                type="text"
                                value={f.word}
                                onChange={(e) => updateFidelFamilyForm(b.id, fIdx, 'word', e.target.value)}
                                placeholder="Word"
                                className="w-full text-center text-xs font-bold rounded border border-slate-200 py-1"
                              />
                              <input
                                type="text"
                                value={f.translation}
                                onChange={(e) => updateFidelFamilyForm(b.id, fIdx, 'translation', e.target.value)}
                                placeholder="Meaning"
                                className="w-full text-center text-[10px] rounded border border-slate-200 py-0.5"
                              />
                            </div>

                            {/* Voice Recording / Audio Control for each order */}
                            <div className="pt-1 border-t border-amber-100">
                              <VoiceAudioControl
                                compact={true}
                                audioUrl={f.audio_url || ''}
                                onAudioChange={(url) => updateFidelFamilyForm(b.id, fIdx, 'audio_url', url)}
                                symbol={f.symbol}
                                word={f.word}
                                orderName={`${f.order}`}
                                fallbackSpeak={() => speakWord(`${f.symbol}. ${f.word || ''}`)}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Card block */}
                {b.block_type === 'card' && (
                  <div className="space-y-3 bg-amber-50/60 p-4 rounded-xl border border-amber-200">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-amber-900 block">Symbol / Character / Number</label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTargetBlockId(b.id);
                                setFidelPickerOpen(true);
                              }}
                              className="text-[11px] text-amber-700 font-extrabold hover:underline"
                            >
                              ፊደል
                            </button>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTargetBlockId(b.id);
                                setEnglishPickerOpen(true);
                              }}
                              className="text-[11px] text-indigo-700 font-extrabold hover:underline"
                            >
                              A-Z
                            </button>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTargetBlockId(b.id);
                                setMathPickerOpen(true);
                              }}
                              className="text-[11px] text-emerald-700 font-extrabold hover:underline"
                            >
                              123
                            </button>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTargetBlockId(b.id);
                                setSciencePickerOpen(true);
                              }}
                              className="text-[11px] text-purple-700 font-extrabold hover:underline"
                            >
                              GK
                            </button>
                          </div>
                        </div>
                        <input type="text" value={b.symbol || ''} onChange={(e) => updateContentBlock(b.id, 'symbol', e.target.value)}
                          placeholder="e.g. ሀ or 1 or A"
                          className="w-full text-center text-3xl font-black rounded-lg border border-amber-300 p-2 bg-white" />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-amber-900 block mb-1">Word / Spoken Text</label>
                        <input type="text" value={b.word || ''} onChange={(e) => updateContentBlock(b.id, 'word', e.target.value)}
                          placeholder="e.g. ሀገር or Apple"
                          className="w-full font-bold rounded-lg border border-amber-300 p-2 bg-white text-sm" />
                        <label className="text-xs font-bold text-amber-900 block mt-2 mb-1">Translation / Meaning</label>
                        <input type="text" value={b.translation || ''} onChange={(e) => updateContentBlock(b.id, 'translation', e.target.value)}
                          placeholder="e.g. Country or ፖም"
                          className="w-full rounded-lg border border-amber-300 p-2 bg-white text-xs" />
                      </div>
                      <div>
                        <VoiceAudioControl
                          audioUrl={b.audio_url || ''}
                          onAudioChange={(url) => updateContentBlock(b.id, 'audio_url', url)}
                          symbol={b.symbol}
                          word={b.word}
                          fallbackSpeak={() => speakWord(`${b.symbol || ''}. ${b.word || ''}`)}
                        />
                      </div>
                    </div>

                    {/* Inline helper: If symbol matches an Amharic Fidel family */}
                    {(() => {
                      const matchedFamily = findFidelFamily(b.symbol);
                      if (!matchedFamily) return null;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-amber-200/80 bg-white/70 -mx-4 -mb-4 px-4 py-2.5 rounded-b-xl">
                          <div className="flex items-center gap-1.5 text-xs text-amber-900">
                            <span className="text-base">✨</span>
                            <span>
                              Amharic Fidel Family detected: <strong>{matchedFamily.name}</strong> ({matchedFamily.forms.map(f => f.symbol).join(', ')})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => convertCardToFidelFamily(b.id, matchedFamily)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black px-3.5 py-1.5 text-xs shadow-xs transition hover:scale-102"
                            title="Convert this single card into a unified 7-form family card"
                          >
                            <span>⚡ Convert to Full {matchedFamily.base} Family Card (7 Forms Unified)</span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Text block */}
                {b.block_type === 'sentence' && (
                  <div className="grid gap-4 rounded-xl border border-sky-200 bg-sky-50 p-4 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-sky-900">Sentence to teach</label>
                      <textarea rows={4} value={b.sentence || ''}
                        onChange={(e) => updateContentBlock(b.id, 'sentence', e.target.value)}
                        placeholder="Write the sentence the child will learn..."
                        className="w-full rounded-lg border border-sky-300 bg-white p-3 text-lg font-semibold" />
                      <p className="mt-1 text-xs text-sky-800">This sentence appears as a learning example before the practice activities.</p>
                    </div>
                    <div>
                      <label className="mb-2 block text-xs font-bold text-sky-900">Record or upload the sentence</label>
                      <VoiceAudioControl
                        audioUrl={b.audio_url || ''}
                        onAudioChange={(url) => updateContentBlock(b.id, 'audio_url', url)}
                        symbol="Sentence"
                        word={b.sentence || ''}
                        fallbackSpeak={() => speakWord(b.sentence || '')}
                      />
                    </div>
                  </div>
                )}

                {/* Text block */}
                {b.block_type === 'text' && (
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-600">Story / Text Instruction</label>
                    <textarea rows={4} value={b.content || ''} onChange={(e) => updateContentBlock(b.id, 'content', e.target.value)}
                      placeholder="Write friendly instructions or a short story for young children..."
                      className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
                  </div>
                )}

                {/* Audio block */}
                {b.block_type === 'audio' && (
                  <div className="space-y-3">
                    <VoiceAudioControl
                      audioUrl={b.audio_url || ''}
                      onAudioChange={(url) => updateContentBlock(b.id, 'audio_url', url)}
                      symbol="Audio"
                      word={b.transcript}
                      fallbackSpeak={() => speakWord(b.transcript || b.title || '')}
                    />
                    <div>
                      <label className="text-xs font-bold text-slate-600 block mb-1">Spoken Transcript / Prompt</label>
                      <input type="text" value={b.transcript || ''} onChange={(e) => updateContentBlock(b.id, 'transcript', e.target.value)}
                        placeholder="e.g. Listen and say: ሀ!"
                        className="w-full rounded-lg border border-slate-300 p-2 text-sm" />
                    </div>
                  </div>
                )}

                {/* Video block */}
                {b.block_type === 'video' && (
                  <div className="space-y-4 rounded-xl border border-sky-200 bg-sky-50/60 p-4">
                    <p className="text-sm font-bold text-sky-950">Add a video lesson. Paste a YouTube/Vimeo link or upload a video; choose the watch threshold used for completion.</p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="text-xs font-bold text-slate-600">Video link *</label>
                        <input type="text" value={b.video_url || ''} onChange={(e) => updateContentBlock(b.id, 'video_url', e.target.value)}
                          placeholder="Paste a YouTube/Vimeo link or upload a video below"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" />
                        <div className="mt-2"><UploadButton accept="video/*" label="Upload Video" onUploaded={(url) => updateContentBlock(b.id, 'video_url', url)} /></div>
                      </div>
                      <label className="text-xs font-bold text-slate-600">Instructions for the child
                        <input type="text" value={b.instructions || ''} onChange={(e) => updateContentBlock(b.id, 'instructions', e.target.value)}
                          placeholder="Watch carefully and notice how the plants grow."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-slate-600">Video length (seconds)
                        <input type="number" min="1" value={b.duration_seconds || ''} onChange={(e) => updateContentBlock(b.id, 'duration_seconds', e.target.value)}
                          placeholder="e.g. 120"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-slate-600">Completion threshold (%)
                        <input type="number" min="50" max="100" value={b.completion_threshold ?? 90} onChange={(e) => updateContentBlock(b.id, 'completion_threshold', e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" />
                        <span className="mt-1 block font-normal text-slate-500">The student must watch at least this percentage before the step counts as complete.</span>
                      </label>
                      <label className="text-xs font-bold text-slate-600">Thumbnail image (optional)
                        <input type="text" value={b.thumbnail_url || ''} onChange={(e) => updateContentBlock(b.id, 'thumbnail_url', e.target.value)}
                          placeholder="Paste image URL or upload below"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" />
                        <span className="mt-2 block"><UploadButton accept="image/*" label="Upload Thumbnail" onUploaded={(url) => updateContentBlock(b.id, 'thumbnail_url', url)} /></span>
                      </label>
                    </div>
                    {b.video_url?.startsWith('/uploads/') && <video controls src={resolveFileUrl(b.video_url)} poster={b.thumbnail_url ? resolveFileUrl(b.thumbnail_url) : undefined} className="aspect-video max-h-64 w-full rounded-xl bg-slate-900" />}
                    {videoEmbedUrl(b.video_url) && <iframe title={`${b.title || 'Video'} preview`} src={videoEmbedUrl(b.video_url)} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen className="aspect-video max-h-64 w-full rounded-xl bg-slate-900" />}
                    {b.thumbnail_url && <img src={resolveFileUrl(b.thumbnail_url)} alt="Video thumbnail preview" className="h-24 rounded-lg border border-slate-200 object-cover" />}
                  </div>
                )}

                {/* Image block */}
                {b.block_type === 'image' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-slate-600 block mb-1">Image</label>
                      <input type="text" value={b.file_url || ''} onChange={(e) => updateContentBlock(b.id, 'file_url', e.target.value)}
                        placeholder="Image URL or upload below"
                        className="w-full rounded-lg border border-slate-300 p-2 text-sm mb-2" />
                      <UploadButton accept="image/*" label="Upload Image" onUploaded={(url) => updateContentBlock(b.id, 'file_url', url)} />
                      {b.file_url && <img src={b.file_url} alt="preview" className="mt-2 h-24 w-auto rounded-lg border object-contain" />}
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600 block mb-1">Caption / Description</label>
                      <input type="text" value={b.caption || ''} onChange={(e) => updateContentBlock(b.id, 'caption', e.target.value)}
                        placeholder="Look at this friendly lion!"
                        className="w-full rounded-lg border border-slate-300 p-2 text-sm" />
                    </div>
                  </div>
                )}

              </div>
            ))}
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <NavBack to={1} />
            <NavNext to={3} label="Next: Materials and Files" validate={validateLearningContent} />
          </div>
        </div>
      )}

      {/* ── STEP 3: MATERIALS AND FILES ─────────────────────────────────── */}
      {step === 3 && (
        <div className="p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-xl font-black text-slate-800">Step 3: Materials and Files</h3>
              <p className="mt-1 text-sm text-slate-500">Attach worksheets, documents, presentations, audio, or other resources. This step is optional.</p>
            </div>
            <button type="button" onClick={() => setMaterialBlocks((items) => [...items, { id: `material-${Date.now()}`, title: '', description: '', type: 'pdf', file_url: '' }])} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"><MdAdd /> Add Material</button>
          </div>
          {materialBlocks.length === 0 && <div className="rounded-2xl border-2 border-dashed border-slate-200 p-10 text-center text-slate-500"><p className="font-bold">No extra materials added</p><p className="mt-1 text-sm">Your learning cards, text, pictures, audio, and videos are already part of Step 2.</p></div>}
          <div className="space-y-4">
            {materialBlocks.map((material, index) => (
              <div key={material.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between"><h4 className="font-black text-slate-800">Material {index + 1}</h4><button type="button" onClick={() => setMaterialBlocks((items) => items.filter((item) => item.id !== material.id))} className="inline-flex items-center gap-1 text-sm font-bold text-rose-600"><MdDelete /> Remove</button></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input value={material.title} onChange={(e) => setMaterialBlocks((items) => items.map((item) => item.id === material.id ? { ...item, title: e.target.value } : item))} placeholder="Material title" className="rounded-xl border border-slate-200 p-3 text-sm" />
                  <select value={material.type} onChange={(e) => setMaterialBlocks((items) => items.map((item) => item.id === material.id ? { ...item, type: e.target.value } : item))} className="rounded-xl border border-slate-200 p-3 text-sm">
                    {['pdf', 'document', 'presentation', 'image', 'audio', 'video', 'other'].map((type) => <option key={type} value={type}>{type.charAt(0).toUpperCase() + type.slice(1)}</option>)}
                  </select>
                  <div className="sm:col-span-2"><input value={material.file_url} onChange={(e) => setMaterialBlocks((items) => items.map((item) => item.id === material.id ? { ...item, file_url: e.target.value } : item))} placeholder="Paste resource URL or upload a file" className="mb-2 w-full rounded-xl border border-slate-200 p-3 text-sm" /><UploadButton accept="*/*" label="Upload File" onUploaded={(url, uploadedFile) => setMaterialBlocks((items) => items.map((item) => item.id === material.id ? { ...item, file_url: url, type: typeFromFileName(uploadedFile?.original_name || url) } : item))} /></div>
                  <textarea rows={2} value={material.description} onChange={(e) => setMaterialBlocks((items) => items.map((item) => item.id === material.id ? { ...item, description: e.target.value } : item))} placeholder="Description or instructions (optional)" className="rounded-xl border border-slate-200 p-3 text-sm sm:col-span-2" />
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-4"><NavBack to={2} label="Back to Learning Content" /><NavNext to={4} label="Next: Activities and Practice" validate={() => materialBlocks.some((item) => !item.title.trim() || !item.file_url.trim()) ? 'Each material needs both a title and a file or link.' : null} /></div>
        </div>
      )}

      {/* ── STEP 4: PRACTICE ACTIVITIES ─────────────────────────────────── */}
      {step === 4 && (
        <div className="p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-black text-slate-800">Step 4: Activities and Practice</h3>
              <p className="text-sm text-slate-500 mt-1">Optional but recommended. Practice is age-appropriate and fun, not an exam.</p>
            </div>
            <span className="text-xs font-bold bg-emerald-100 text-emerald-800 px-3 py-1.5 rounded-full">{practiceBlocks.length} Activit{practiceBlocks.length !== 1 ? 'ies' : 'y'}</span>
          </div>

          {/* Practice type picker */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">➕ Add a Practice Activity:</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {PRACTICE_TYPES.map((t) => (
                <button key={t.id} onClick={() => addPracticeBlock(t.id)}
                  className="p-3 rounded-xl bg-white border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/50 shadow-xs transition text-left">
                  <span className="block text-xl mb-1">{t.icon}</span>
                  <span className="block text-xs font-black text-slate-800 leading-tight">{t.label}</span>
                  <span className="block text-[11px] text-slate-500 mt-1 leading-snug">{t.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {practiceBlocks.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 p-10 text-center text-slate-400">
              <p className="text-4xl mb-2">🎮</p>
              <p className="font-semibold">No practice activities yet. Add one above, or skip to preview.</p>
            </div>
          )}

          <div className="space-y-4">
            {practiceBlocks.map((p, idx) => (
              <div key={p.id} className="rounded-2xl border-2 border-emerald-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-emerald-500 text-white text-xs font-black flex items-center justify-center">{idx + 1}</span>
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md">{p.activity_mode === 'guided_writing' ? `Write a ${p.writing_kind || 'text'}` : p.activity_mode === 'text_arranging' ? (p.arrange_unit === 'word' ? 'Arrange a Sentence' : 'Arrange a Word / Fidel') : p.activity_mode === 'name_writing' ? 'Write a Name' : p.activity_mode === 'sentence_building' ? 'Build a Sentence' : p.activity_type.replace(/_/g, ' ')}</span>
                    <input type="text" value={p.title}
                      onChange={(e) => updatePracticeBlock(p.id, 'title', e.target.value)}
                      placeholder="Activity title..."
                      className="font-bold text-slate-800 text-sm border-b border-dashed border-slate-300 focus:outline-none focus:border-emerald-500 px-1" />
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => movePractice(idx, -1)} disabled={idx === 0} className="p-1 rounded hover:bg-slate-100 disabled:opacity-30"><MdArrowUpward /></button>
                    <button onClick={() => movePractice(idx, 1)} disabled={idx === practiceBlocks.length - 1} className="p-1 rounded hover:bg-slate-100 disabled:opacity-30"><MdArrowDownward /></button>
                    <button onClick={() => removePracticeBlock(p.id)} className="text-rose-500 hover:text-rose-700 p-1 rounded hover:bg-rose-50"><MdDelete className="text-lg" /></button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-600">Instructions for Child</label>
                  <input type="text" value={p.instructions}
                    onChange={(e) => updatePracticeBlock(p.id, 'instructions', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2 text-sm"
                    placeholder="e.g. Tap the star to count, or match the letter!" />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600">Learning skill (optional)</label>
                  <select
                    value={p.curriculum_objective_id || ''}
                    onChange={(e) => updatePracticeBlock(p.id, 'curriculum_objective_id', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                  >
                    <option value="">No skill selected</option>
                    {curriculumObjectives.map((objective) => (
                      <option key={objective.id} value={String(objective.id)}>
                        {objective.grade_level_name} · {objective.subject_name} · {objective.title || objective.objective_code}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500">The selected skill must match this course’s grade and subject.</p>
                </div>

                <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
                  <label className="text-xs font-bold text-slate-700">Difficulty<select value={p.difficulty || 'beginner'} onChange={(e) => updatePracticeBlock(p.id, 'difficulty', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal"><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
                  <label className="text-xs font-bold text-slate-700">Expected time (minutes)<input type="number" min="1" value={p.estimated_time_minutes || ''} onChange={(e) => updatePracticeBlock(p.id, 'estimated_time_minutes', e.target.value)} placeholder="Optional" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" /></label>
                  <label className="text-xs font-bold text-slate-700">Maximum points<input type="number" min="1" value={p.max_score ?? 100} onChange={(e) => updatePracticeBlock(p.id, 'max_score', e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal" /></label>
                </div>

                {['guided_writing', 'text_arranging'].includes(p.activity_mode) && (
                  <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 space-y-2">
                    {p.activity_mode === 'guided_writing' && p.writing_kind === 'name' ? (
                      <>
                        <p className="text-sm font-bold text-violet-950">The child’s own profile name will appear automatically.</p>
                        <p className="text-xs text-violet-800">No name entry is needed. Each child sees and traces their own saved name.</p>
                      </>
                    ) : (
                      <>
                        <label className="block text-xs font-bold text-violet-900">
                          {p.activity_mode === 'text_arranging' ? (p.arrange_unit === 'word' ? 'Sentence to arrange' : 'Word or Fidel to arrange') : `${p.writing_kind === 'word' ? 'Word' : 'Sentence'} to write`}
                        </label>
                        <textarea rows={p.activity_mode === 'text_arranging' && p.arrange_unit === 'word' || p.writing_kind === 'sentence' ? 3 : 1}
                          value={p.target_text || ''}
                          onChange={(e) => updatePracticeBlock(p.id, 'target_text', e.target.value)}
                          className="w-full rounded-lg border border-violet-300 bg-white p-3 text-lg font-bold"
                          placeholder={p.activity_mode === 'text_arranging' ? 'Enter the correct word or sentence. The child will arrange it.' : 'Enter the exact word or sentence the child should write'} />
                        <p className="text-xs text-violet-800">{p.activity_mode === 'text_arranging' ? 'The child sees shuffled letters or words and arranges them into your correct answer.' : 'The child traces the guide character by character, then sends the writing.'}</p>
                      </>
                    )}
                  </div>
                )}

                {/* Counting — only for pure counting, NOT math operations */}
                {p.activity_type === 'counting' && !p.is_math_operation && (
                  <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                    <p className="text-sm font-bold text-emerald-950">The child sees a random number of one object, counts it, then chooses the matching number. Choose the object, number range, number of rounds, and numeral style.</p>
                    <label className="block text-xs font-bold text-emerald-900">Question shown to the child
                      <input type="text" value={p.prompt || ''} onChange={(e) => updatePracticeBlock(p.id, 'prompt', e.target.value)}
                        placeholder="How many stars do you see?" className="mt-1 w-full rounded-lg border border-emerald-300 bg-white p-2 text-sm font-normal" />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-bold text-emerald-900">Object emoji
                        <input type="text" value={p.objects?.[0]?.emoji || ''} maxLength={8}
                          onChange={(e) => updatePracticeBlock(p.id, 'objects', [{ ...(p.objects?.[0] || {}), emoji: e.target.value }])}
                          placeholder="⭐" className="mt-1 w-full rounded-lg border border-emerald-300 bg-white p-2 text-center text-2xl" />
                      </label>
                      <label className="text-xs font-bold text-emerald-900">Object name
                        <input type="text" value={p.objects?.[0]?.word || ''}
                          onChange={(e) => updatePracticeBlock(p.id, 'objects', [{ ...(p.objects?.[0] || {}), word: e.target.value }])}
                          placeholder="star" className="mt-1 w-full rounded-lg border border-emerald-300 bg-white p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-emerald-900">Smallest number to count
                        <input type="number" min="1" max={p.max || 20} value={p.min || 1}
                          onChange={(e) => updatePracticeBlock(p.id, 'min', Math.max(1, Number(e.target.value) || 1))}
                          className="mt-1 w-full rounded-lg border border-emerald-300 bg-white p-2 text-center text-lg" />
                      </label>
                      <label className="text-xs font-bold text-emerald-900">Largest number to count
                        <input type="number" min={p.min || 1} max="20" value={p.max || 5}
                          onChange={(e) => updatePracticeBlock(p.id, 'max', Math.min(20, Math.max(Number(p.min) || 1, Number(e.target.value) || 1)))}
                          className="mt-1 w-full rounded-lg border border-emerald-300 bg-white p-2 text-center text-lg" />
                      </label>
                      <label className="text-xs font-bold text-emerald-900">Number of rounds
                        <input type="number" min="3" max="10" value={p.rounds || 5}
                          onChange={(e) => updatePracticeBlock(p.id, 'rounds', Math.min(10, Math.max(3, Number(e.target.value) || 3)))}
                          className="mt-1 w-full rounded-lg border border-emerald-300 bg-white p-2 text-center text-lg" />
                      </label>
                      <label className="text-xs font-bold text-emerald-900">Numbers shown to the child
                        <select value={p.numeral_system || 'arabic'} onChange={(e) => updatePracticeBlock(p.id, 'numeral_system', e.target.value)}
                          className="mt-1 w-full rounded-lg border border-emerald-300 bg-white p-2 text-sm font-normal">
                          <option value="arabic">Arabic numerals (1, 2, 3)</option>
                          <option value="geez">Ge’ez numerals (፩, ፪, ፫)</option>
                        </select>
                      </label>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 text-center">
                      <span className="text-3xl">{p.objects?.[0]?.emoji || '⭐'}</span>
                      <p className="mt-1 text-xs font-bold text-slate-600">The child counts this object in a random amount from {p.min || 1} to {p.max || 5} for {p.rounds || 5} rounds.</p>
                    </div>
                  </div>
                )}

                {p.activity_type === 'true_false' && (
                  <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
                    <label className="block text-xs font-bold text-sky-950">Statement shown to the child
                      <textarea rows={2} value={p.statement || ''} onChange={(e) => updatePracticeBlock(p.id, 'statement', e.target.value)} placeholder="A triangle has three sides." className="mt-1 w-full rounded-lg border border-sky-300 bg-white p-3 text-sm font-normal" />
                    </label>
                    <fieldset><legend className="mb-2 text-xs font-bold text-sky-950">Correct answer</legend><div className="flex gap-3">{['true', 'false'].map((answer) => <label key={answer} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold capitalize ${p.correct_answer === answer ? 'border-sky-500 bg-sky-100 text-sky-900' : 'border-sky-200 bg-white text-slate-700'}`}><input type="radio" name={`tf-${p.id}`} checked={p.correct_answer === answer} onChange={() => updatePracticeBlock(p.id, 'correct_answer', answer)} />{answer}</label>)}</div></fieldset>
                  </div>
                )}

                {p.activity_type === 'fill_in_the_blank' && (
                  <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50 p-4">
                    <p className="text-xs font-bold text-violet-950">Write one sentence and place [____] where the missing word goes. The child types the answer.</p>
                    <label className="block text-xs font-bold text-violet-950">Sentence with one blank
                      <input value={p.sentence || ''} onChange={(e) => updatePracticeBlock(p.id, 'sentence', e.target.value)} placeholder="A bee makes [____]." className="mt-1 w-full rounded-lg border border-violet-300 bg-white p-3 text-sm font-normal" />
                    </label>
                    <label className="block text-xs font-bold text-violet-950">Correct word
                      <input value={p.blanks?.[0]?.answer || ''} onChange={(e) => updatePracticeBlock(p.id, 'blanks', [{ ...(p.blanks?.[0] || {}), answer: e.target.value }])} placeholder="honey" className="mt-1 w-full rounded-lg border border-violet-300 bg-white p-3 text-sm font-normal" />
                    </label>
                  </div>
                )}

                {['reading', 'story_reading', 'writing', 'drawing', 'coloring', 'speaking', 'pronunciation'].includes(p.activity_type) && (
                  <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                    {['reading', 'story_reading'].includes(p.activity_type) ? (
                      <label className="block text-xs font-bold text-indigo-950">{p.activity_type === 'story_reading' ? 'Story passage' : 'Passage for the child to read'}<textarea rows={5} value={p.text || ''} onChange={(e) => updatePracticeBlock(p.id, 'text', e.target.value)} placeholder="Write a short passage suitable for this grade." className="mt-1 w-full rounded-lg border border-indigo-300 bg-white p-3 text-sm font-normal" /></label>
                    ) : (
                      <label className="block text-xs font-bold text-indigo-950">Prompt shown to the child<textarea rows={3} value={p.prompt || ''} onChange={(e) => updatePracticeBlock(p.id, 'prompt', e.target.value)} placeholder={p.activity_type === 'writing' ? 'Write two things plants need to grow.' : p.activity_type === 'drawing' ? 'Draw a plant and label its parts.' : p.activity_type === 'coloring' ? 'Color the picture carefully.' : p.activity_type === 'pronunciation' ? 'Say the word “sun” clearly.' : 'Say the answer aloud and record it.'} className="mt-1 w-full rounded-lg border border-indigo-300 bg-white p-3 text-sm font-normal" /></label>
                    )}
                    {p.activity_type === 'writing' && <label className="block text-xs font-bold text-indigo-950">Minimum words (optional)<input type="number" min="0" value={p.min_words || 0} onChange={(e) => updatePracticeBlock(p.id, 'min_words', Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-indigo-300 bg-white p-2 text-sm font-normal" /></label>}
                    <p className="text-xs text-indigo-800">{['reading', 'story_reading'].includes(p.activity_type) ? 'The student reads the passage and submits a response for the instructor.' : ['writing', 'drawing', 'coloring', 'speaking', 'pronunciation'].includes(p.activity_type) ? 'The student submits a response for instructor review.' : ''}</p>
                  </div>
                )}

                {p.activity_type === 'vocabulary_practice' && (
                  <div className="space-y-3 rounded-xl border border-cyan-200 bg-cyan-50 p-4">
                    <p className="text-xs font-bold text-cyan-950">Add the words and meanings the child will learn.</p>
                    {(p.words || []).map((item, wordIndex) => <div key={wordIndex} className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]"><input value={item.word || ''} onChange={(e) => updatePracticeBlock(p.id, 'words', p.words.map((word, index) => index === wordIndex ? { ...word, word: e.target.value } : word))} placeholder="Word" className="rounded-lg border border-cyan-300 bg-white p-2 text-sm" /><input value={item.definition || ''} onChange={(e) => updatePracticeBlock(p.id, 'words', p.words.map((word, index) => index === wordIndex ? { ...word, definition: e.target.value } : word))} placeholder="Meaning" className="rounded-lg border border-cyan-300 bg-white p-2 text-sm" /><button type="button" onClick={() => updatePracticeBlock(p.id, 'words', p.words.filter((_, index) => index !== wordIndex))} className="rounded-lg px-3 font-bold text-rose-600 hover:bg-rose-50">Remove</button></div>)}
                    <button type="button" onClick={() => updatePracticeBlock(p.id, 'words', [...(p.words || []), { word: '', definition: '' }])} className="text-sm font-bold text-cyan-800">+ Add word</button>
                  </div>
                )}

                {p.activity_type === 'worksheet' && (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4"><label className="block text-xs font-bold text-amber-950">Worksheet file or URL<input value={p.worksheet_url || ''} onChange={(e) => updatePracticeBlock(p.id, 'worksheet_url', e.target.value)} placeholder="Paste a worksheet link or upload a file" className="mt-1 w-full rounded-lg border border-amber-300 bg-white p-2 text-sm font-normal" /></label><UploadButton accept=".pdf,image/*,.doc,.docx" label="Upload Worksheet" onUploaded={(url) => updatePracticeBlock(p.id, 'worksheet_url', url)} /></div>
                )}

                {p.activity_type === 'puzzle' && (
                  <div className="grid gap-3 rounded-xl border border-fuchsia-200 bg-fuchsia-50 p-4 sm:grid-cols-3"><label className="text-xs font-bold text-fuchsia-950">Puzzle type<input value={p.puzzle_type || ''} onChange={(e) => updatePracticeBlock(p.id, 'puzzle_type', e.target.value)} placeholder="e.g. word puzzle" className="mt-1 w-full rounded-lg border border-fuchsia-300 bg-white p-2 text-sm font-normal" /></label><label className="text-xs font-bold text-fuchsia-950 sm:col-span-2">Puzzle prompt or content<textarea rows={3} value={p.puzzle_data || ''} onChange={(e) => updatePracticeBlock(p.id, 'puzzle_data', e.target.value)} placeholder="Write the puzzle instructions or content for the child." className="mt-1 w-full rounded-lg border border-fuchsia-300 bg-white p-2 text-sm font-normal" /></label></div>
                )}

                {p.activity_type === 'number_tracing' && (
                  <label className="block rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-bold text-amber-950">Numbers to trace (comma-separated)<input value={(p.trace_chars || []).join(', ')} onChange={(e) => updatePracticeBlock(p.id, 'trace_chars', e.target.value.split(',').map((value) => value.trim()).filter(Boolean))} placeholder="1, 2, 3" className="mt-1 w-full rounded-lg border border-amber-300 bg-white p-3 text-sm font-normal" /><span className="mt-1 block font-normal text-amber-800">The child traces each number in order.</span></label>
                )}

                {/* Matching */}
                {p.activity_type === 'matching' && (
                  <div className="bg-emerald-50/50 p-4 rounded-xl border border-emerald-200 space-y-3">
                    <p className="text-xs font-bold text-emerald-900">Matching Pairs (Left → Right):</p>
                    {(p.pairs || []).map((pair, pIdx) => (
                      <div key={pIdx} className="flex items-center gap-3">
                        <input type="text" value={pair.left}
                          onChange={(e) => { const np = [...p.pairs]; np[pIdx] = { ...np[pIdx], left: e.target.value }; updatePracticeBlock(p.id, 'pairs', np); }}
                          placeholder="Left (e.g. ሀ)"
                          className="flex-1 rounded-lg border border-emerald-300 p-2 text-sm bg-white font-bold text-center" />
                        <span className="text-emerald-700 font-bold">⇄</span>
                        <input type="text" value={pair.right}
                          onChange={(e) => { const np = [...p.pairs]; np[pIdx] = { ...np[pIdx], right: e.target.value }; updatePracticeBlock(p.id, 'pairs', np); }}
                          placeholder="Right (e.g. ሀብታም)"
                          className="flex-1 rounded-lg border border-emerald-300 p-2 text-sm bg-white font-bold text-center" />
                        <button onClick={() => { const np = p.pairs.filter((_, i) => i !== pIdx); updatePracticeBlock(p.id, 'pairs', np); }}
                          className="text-rose-400 hover:text-rose-600 p-1"><MdDelete /></button>
                      </div>
                    ))}
                    <button onClick={() => updatePracticeBlock(p.id, 'pairs', [...(p.pairs || []), { left: '', right: '' }])}
                      className="text-xs font-bold text-emerald-700 hover:text-emerald-900 underline flex items-center gap-1">
                      <MdAdd className="text-sm" /> Add another pair
                    </button>
                  </div>
                )}

                {/* Multiple Choice */}
                {p.activity_type === 'multiple_choice' && (
                  <div className="bg-emerald-50/50 p-4 rounded-xl border border-emerald-200 space-y-3">
                    <div>
                      <label className="text-xs font-bold text-emerald-900 block mb-1">Question Prompt</label>
                      <input type="text" value={p.question || ''} onChange={(e) => updatePracticeBlock(p.id, 'question', e.target.value)}
                        placeholder="e.g. Which letter makes the sound 'Ha'?"
                        className="w-full rounded-lg border border-emerald-300 p-2 text-sm bg-white" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-emerald-900 block">Answer Options (enter each one):</label>
                      {(p.options || ['', '', '', '']).map((opt, oIdx) => (
                        <div key={oIdx} className="flex items-center gap-2">
                          <span className={`w-6 h-6 rounded-full text-xs font-black flex items-center justify-center ${opt === p.correct_answer ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-600'}`}>
                            {String.fromCharCode(65 + oIdx)}
                          </span>
                          <input type="text" value={opt}
                            onChange={(e) => { const opts = [...(p.options || ['', '', '', ''])]; opts[oIdx] = e.target.value; updatePracticeBlock(p.id, 'options', opts); }}
                            placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                            className="flex-1 rounded-lg border border-emerald-300 p-2 text-sm bg-white" />
                          <button onClick={() => updatePracticeBlock(p.id, 'correct_answer', opt)}
                            className={`text-xs px-2 py-1 rounded-lg font-bold border transition ${opt === p.correct_answer ? 'bg-emerald-500 text-white border-emerald-500' : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'}`}>
                            {opt === p.correct_answer ? '✓ Correct' : 'Mark Correct'}
                          </button>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-emerald-700">Click "Mark Correct" next to the right answer.</p>
                  </div>
                )}

                {/* ── Listen & Pick (Generic: letter, animal, number, symbol, color…) ── */}
                {p.activity_type === 'listening' && (
                  <div className="bg-purple-50/50 p-4 rounded-xl border border-purple-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 pb-2">
                      <p className="text-xs font-bold text-purple-900">🎧 Listen &amp; Pick — works for letters, animals, numbers, colors, symbols…</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-purple-700">Quick Presets:</span>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'audio_sound', 'ሀ');
                          updatePracticeBlock(p.id, 'options', ['ሀ', 'ሁ', 'ሂ', 'ሃ']);
                          updatePracticeBlock(p.id, 'correct_answer', 'ሀ');
                          updatePracticeBlock(p.id, 'question', 'Which Fidel did you hear?');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-purple-200 text-purple-700 rounded-md hover:bg-purple-100">
                          🔤 Fidel (ሀ)
                        </button>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'audio_sound', 'Lion');
                          updatePracticeBlock(p.id, 'options', ['Lion 🦁', 'Cat 🐱', 'Dog 🐶', 'Elephant 🐘']);
                          updatePracticeBlock(p.id, 'correct_answer', 'Lion 🦁');
                          updatePracticeBlock(p.id, 'question', 'Which animal did you hear?');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-purple-200 text-purple-700 rounded-md hover:bg-purple-100">
                          🦁 Animals
                        </button>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'audio_sound', 'Plus');
                          updatePracticeBlock(p.id, 'options', ['➕ Plus', '➖ Minus', '✖️ Multiply', '➗ Divide']);
                          updatePracticeBlock(p.id, 'correct_answer', '➕ Plus');
                          updatePracticeBlock(p.id, 'question', 'Which math symbol did you hear?');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-purple-200 text-purple-700 rounded-md hover:bg-purple-100">
                          ➕ Math Symbols
                        </button>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'audio_sound', 'Five');
                          updatePracticeBlock(p.id, 'options', ['3', '4', '5', '6']);
                          updatePracticeBlock(p.id, 'correct_answer', '5');
                          updatePracticeBlock(p.id, 'question', 'Which number did you hear?');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-purple-200 text-purple-700 rounded-md hover:bg-purple-100">
                          🔢 Numbers
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-purple-800 block mb-1">Question / Prompt for Child</label>
                      <input type="text" value={p.question || 'What sound did you hear?'}
                        onChange={(e) => updatePracticeBlock(p.id, 'question', e.target.value)}
                        placeholder="e.g. Which animal did you hear? or What number was spoken?"
                        className="w-full rounded-lg border border-purple-300 p-2 text-sm font-semibold bg-white" />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-bold text-purple-800 block mb-1">What to Hear (the correct answer — letter, word, number, animal…)</label>
                        <input type="text" value={p.audio_sound || ''}
                          onChange={(e) => updatePracticeBlock(p.id, 'audio_sound', e.target.value)}
                          placeholder="e.g.  ሀ  or  Lion  or  Plus  or  5"
                          className="w-full rounded-lg border border-purple-300 p-2 text-xl font-bold bg-white text-center" />
                        <p className="text-xs text-purple-600 mt-1">If no audio file is recorded, the system will speak this text aloud (TTS).</p>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-purple-800 block mb-1">Audio Recording (optional — record or upload a sound)</label>
                        <VoiceAudioControl
                          audioUrl={p.audio_url || ''}
                          onAudioChange={(url) => updatePracticeBlock(p.id, 'audio_url', url)}
                          symbol={p.audio_sound || ''}
                          orderName="listening"
                          compact={false}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-purple-800 block mb-1">
                        Choice Buttons (comma-separated — can be letters, animals, numbers, colors, emojis…)
                      </label>
                      <input type="text" value={(p.options || []).join(', ')}
                        onChange={(e) => updatePracticeBlock(p.id, 'options', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                        placeholder="e.g.  ሀ, ሁ, ሂ, ሃ   or   Lion 🦁, Cat 🐱, Dog 🐶, Elephant 🐘"
                        className="w-full rounded-lg border border-purple-300 p-2 text-sm font-bold bg-white" />
                      <p className="text-xs text-purple-600 mt-1">Enter 2–4 choices separated by commas. The child will tap the one they heard.</p>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-purple-800 block mb-1">Correct Answer — tap the right one below:</label>
                      <div className="flex flex-wrap gap-2">
                        {(p.options || []).filter(Boolean).map((opt, oIdx) => (
                          <button key={oIdx} type="button"
                            onClick={() => updatePracticeBlock(p.id, 'correct_answer', opt)}
                            className={`px-4 py-2 rounded-xl text-lg font-black border-2 transition ${opt === p.correct_answer ? 'bg-purple-600 text-white border-purple-600' : 'border-purple-300 text-purple-800 hover:bg-purple-50'}`}>
                            {opt} {opt === p.correct_answer && '✓'}
                          </button>
                        ))}
                      </div>
                      {!p.correct_answer && <p className="text-xs text-rose-600 mt-1">⚠ Tap a choice above to mark the correct answer.</p>}
                    </div>
                  </div>
                )}

                {/* ── Letter / Fidel Tracing — multi-character sequence ── */}
                {p.activity_type === 'letter_tracing' && (
                  <div className="bg-indigo-50/50 p-4 rounded-xl border border-indigo-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2">
                      <p className="text-xs font-bold text-indigo-900">✏️ Write &amp; Trace — Child traces each character in sequence (e.g. ሀ, ሁ, ሂ...)</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-indigo-700">Quick Presets:</span>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'trace_chars', ['ሀ', 'ሁ', 'ሂ', 'ሃ', 'ሄ', 'ህ', 'ሆ']);
                          updatePracticeBlock(p.id, 'trace_char', 'ሀ');
                          updatePracticeBlock(p.id, 'guide_word', 'ሀገር');
                          updatePracticeBlock(p.id, 'guide_sound', 'Ha');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-indigo-200 text-indigo-700 rounded-md hover:bg-indigo-100">
                          🔤 ሀ Family (7)
                        </button>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'trace_chars', ['ለ', 'ሉ', 'ሊ', 'ላ', 'ሌ', 'ል', 'ሎ']);
                          updatePracticeBlock(p.id, 'trace_char', 'ለ');
                          updatePracticeBlock(p.id, 'guide_word', 'ልብ');
                          updatePracticeBlock(p.id, 'guide_sound', 'Le');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-indigo-200 text-indigo-700 rounded-md hover:bg-indigo-100">
                          🔤 ለ Family (7)
                        </button>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'trace_chars', ['A', 'B', 'C', 'D', 'E']);
                          updatePracticeBlock(p.id, 'trace_char', 'A');
                          updatePracticeBlock(p.id, 'guide_word', 'Apple');
                          updatePracticeBlock(p.id, 'guide_sound', 'Ay');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-indigo-200 text-indigo-700 rounded-md hover:bg-indigo-100">
                          🔤 English (A–E)
                        </button>
                        <button type="button" onClick={() => {
                          updatePracticeBlock(p.id, 'trace_chars', ['1', '2', '3', '4', '5']);
                          updatePracticeBlock(p.id, 'trace_char', '1');
                          updatePracticeBlock(p.id, 'guide_word', 'One');
                          updatePracticeBlock(p.id, 'guide_sound', 'One');
                        }} className="px-2 py-0.5 text-xs font-bold bg-white border border-indigo-200 text-indigo-700 rounded-md hover:bg-indigo-100">
                          🔢 Numbers (1–5)
                        </button>
                      </div>
                    </div>

                    {/* Multi-character input */}
                    <div>
                      <label className="text-xs font-bold text-indigo-800 block mb-1">
                        Characters to Trace (comma-separated — e.g. ሀ, ሁ, ሂ, ሃ, ሄ, ህ, ሆ)
                      </label>
                      <input type="text"
                        value={p.trace_chars ? p.trace_chars.join(', ') : (p.trace_char ? p.trace_char : '')}
                        onChange={(e) => {
                          const chars = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
                          updatePracticeBlock(p.id, 'trace_chars', chars);
                          updatePracticeBlock(p.id, 'trace_char', chars[0] || '');
                        }}
                        placeholder="ሀ, ሁ, ሂ, ሃ, ሄ, ህ, ሆ   or   A, B, C   or   1, 2, 3"
                        className="w-full rounded-lg border border-indigo-300 p-2 text-xl font-bold bg-white" />
                      <p className="text-xs text-indigo-600 mt-1">
                        Enter one or many characters. For a full Fidel family, paste all 7 (ሀ, ሁ, ሂ, ሃ, ሄ, ህ, ሆ).
                        The child traces each one in order, like flashcard writing drills.
                      </p>
                    </div>

                    {/* Preview of characters */}
                    {(p.trace_chars || [p.trace_char]).filter(Boolean).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {(p.trace_chars || [p.trace_char]).filter(Boolean).map((ch, ci) => (
                          <span key={ci} className="w-12 h-12 rounded-xl border-2 border-indigo-300 bg-white flex items-center justify-center text-2xl font-black text-indigo-800">
                            {ch}
                          </span>
                        ))}
                        <span className="text-xs text-indigo-600 self-center">
                          ({(p.trace_chars || [p.trace_char]).filter(Boolean).length} character{(p.trace_chars || [p.trace_char]).filter(Boolean).length !== 1 ? 's' : ''} in sequence)
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-xs font-bold text-indigo-800 block mb-1">Example Word</label>
                        <input type="text" value={p.guide_word || ''}
                          onChange={(e) => updatePracticeBlock(p.id, 'guide_word', e.target.value)}
                          placeholder="ሀገር"
                          className="w-full rounded-lg border border-indigo-300 p-2 text-lg font-bold bg-white" />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-indigo-800 block mb-1">Pronunciation / Sound</label>
                        <input type="text" value={p.guide_sound || ''}
                          onChange={(e) => updatePracticeBlock(p.id, 'guide_sound', e.target.value)}
                          placeholder="Ha, Hu, Hi…"
                          className="w-full rounded-lg border border-indigo-300 p-2 text-sm bg-white" />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-indigo-800 block mb-1">Audio (optional)</label>
                        <VoiceAudioControl
                          audioUrl={p.audio_url || ''}
                          onAudioChange={(url) => updatePracticeBlock(p.id, 'audio_url', url)}
                          symbol={(p.trace_chars || [p.trace_char])[0] || ''}
                          orderName="tracing"
                          compact={false}
                        />
                      </div>
                    </div>

                    <div className="rounded-xl bg-indigo-100 border border-indigo-200 p-3 text-xs text-indigo-800">
                      <strong>How it works:</strong> The child sees each character as a large watermark on a canvas with school guidelines.
                      They trace it with finger or mouse, tap <em>&quot;Done&quot;</em>, then automatically advance to the next character in the sequence!
                    </div>
                  </div>
                )}

                {/* ── Math Operations (supports +, -, ×, ÷ and multiple questions) ── */}
                {(p.is_math_operation || p.activity_config?.is_math_operation) && p.activity_type === 'counting' && (() => {
                  const problems = p.problems && p.problems.length > 0 ? p.problems : [{
                    id: 'prob-default',
                    operation_a: p.operation_a ?? 3,
                    operation_b: p.operation_b ?? 2,
                    operator: p.operator || '+',
                    item_emoji: p.item_emoji || '🍎',
                    options: p.options || ['4', '5', '6', '7'],
                    correct_answer: p.correct_answer || '5',
                    question: p.question || `What is ${p.operation_a ?? 3} ${p.operator || '+'} ${p.operation_b ?? 2}?`,
                  }];

                  const calcAnswer = (a, op, b) => {
                    if (op === '+') return String(a + b);
                    if (op === '-') return String(Math.max(0, a - b));
                    if (op === '×') return String(a * b);
                    if (op === '÷') return b !== 0 ? String(Math.round(a / b * 10) / 10) : '0';
                    return String(a + b);
                  };

                  const updateProblem = (probIdx, field, val) => {
                    const next = [...problems];
                    const item = { ...next[probIdx], [field]: val };
                    if (field === 'operation_a' || field === 'operation_b' || field === 'operator') {
                      const a = Number(field === 'operation_a' ? val : item.operation_a ?? 3);
                      const b = Number(field === 'operation_b' ? val : item.operation_b ?? 2);
                      const op = field === 'operator' ? val : item.operator || '+';
                      const ans = calcAnswer(a, op, b);
                      item.correct_answer = ans;
                      item.question = `What is ${a} ${op} ${b}?`;
                      // Auto suggest nearby options
                      const numAns = Number(ans);
                      if (!isNaN(numAns)) {
                        item.options = [String(Math.max(0, numAns - 1)), ans, String(numAns + 1), String(numAns + 2)];
                      }
                    }
                    next[probIdx] = item;
                    updatePracticeBlock(p.id, 'problems', next);

                    // Sync primary problem fields for top-level compat
                    if (probIdx === 0) {
                      updatePracticeBlock(p.id, 'operation_a', item.operation_a);
                      updatePracticeBlock(p.id, 'operation_b', item.operation_b);
                      updatePracticeBlock(p.id, 'operator', item.operator);
                      updatePracticeBlock(p.id, 'item_emoji', item.item_emoji);
                      updatePracticeBlock(p.id, 'options', item.options);
                      updatePracticeBlock(p.id, 'correct_answer', item.correct_answer);
                      updatePracticeBlock(p.id, 'question', item.question);
                    }
                  };

                  const addProblem = () => {
                    const newProb = {
                      id: `prob-${Date.now()}`,
                      operation_a: 4,
                      operation_b: 2,
                      operator: '+',
                      item_emoji: '⭐',
                      options: ['5', '6', '7', '8'],
                      correct_answer: '6',
                      question: 'What is 4 + 2?',
                    };
                    const next = [...problems, newProb];
                    updatePracticeBlock(p.id, 'problems', next);
                  };

                  const removeProblem = (probIdx) => {
                    if (problems.length <= 1) return;
                    const next = problems.filter((_, i) => i !== probIdx);
                    updatePracticeBlock(p.id, 'problems', next);
                  };

                  return (
                    <div className="bg-amber-50/50 p-4 rounded-xl border border-amber-200 space-y-4">
                      <div className="flex items-center justify-between border-b border-amber-200 pb-2">
                        <p className="text-xs font-bold text-amber-900">
                          ➕ Math Operations — Visual Emoji Math (＋, －, ✕, ÷) · {problems.length} Question{problems.length !== 1 ? 's' : ''}
                        </p>
                        <button
                          type="button"
                          onClick={addProblem}
                          className="inline-flex items-center gap-1 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-black shadow-xs cursor-pointer"
                        >
                          <MdAdd /> Add Another Math Question
                        </button>
                      </div>

                      <div className="space-y-4">
                        {problems.map((prob, probIdx) => (
                          <div key={prob.id || probIdx} className="bg-white rounded-xl p-3.5 border border-amber-200 shadow-xs space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full">
                                Problem #{probIdx + 1}
                              </span>
                              {problems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeProblem(probIdx)}
                                  className="text-rose-500 hover:text-rose-700 text-xs font-bold p-1 rounded hover:bg-rose-50"
                                >
                                  <MdDelete className="text-base inline" /> Remove
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <div>
                                <label className="text-[11px] font-bold text-amber-800 block mb-1">First Number (A)</label>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={prob.operation_a ?? 3}
                                  onChange={(e) => updateProblem(probIdx, 'operation_a', Number(e.target.value))}
                                  className="w-full rounded-lg border border-amber-300 p-2 text-center text-xl font-black bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-bold text-amber-800 block mb-1">Operator</label>
                                <select
                                  value={prob.operator || '+'}
                                  onChange={(e) => updateProblem(probIdx, 'operator', e.target.value)}
                                  className="w-full rounded-lg border border-amber-300 p-2 text-center text-xl font-black bg-white"
                                >
                                  <option value="+">＋ Add</option>
                                  <option value="-">－ Subtract</option>
                                  <option value="×">✕ Multiply</option>
                                  <option value="÷">÷ Divide</option>
                                </select>
                              </div>
                              <div>
                                <label className="text-[11px] font-bold text-amber-800 block mb-1">Second Number (B)</label>
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={prob.operation_b ?? 2}
                                  onChange={(e) => updateProblem(probIdx, 'operation_b', Number(e.target.value))}
                                  className="w-full rounded-lg border border-amber-300 p-2 text-center text-xl font-black bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-bold text-amber-800 block mb-1">Item Emoji</label>
                                <input
                                  type="text"
                                  value={prob.item_emoji || '🍎'}
                                  onChange={(e) => updateProblem(probIdx, 'item_emoji', e.target.value)}
                                  className="w-full rounded-lg border border-amber-300 p-2 text-center text-2xl bg-white"
                                />
                              </div>
                            </div>

                            {/* Live calculation banner */}
                            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <span className="text-2xl font-black text-amber-800">{prob.operation_a ?? 3}</span>
                                <span className="text-2xl font-black text-amber-600">{prob.operator || '+'}</span>
                                <span className="text-2xl font-black text-amber-800">{prob.operation_b ?? 2}</span>
                                <span className="text-2xl font-black text-slate-400">=</span>
                                <span className="text-2xl font-black text-emerald-700">{prob.correct_answer || '?'}</span>
                              </div>
                              <span className="text-xs text-amber-700 font-semibold">(auto-calculated answer)</span>
                            </div>

                            {/* Answer Choices */}
                            <div>
                              <label className="text-[11px] font-bold text-amber-800 block mb-1">Answer Choices (comma-separated)</label>
                              <input
                                type="text"
                                value={(prob.options || []).join(', ')}
                                onChange={(e) => updateProblem(probIdx, 'options', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))}
                                placeholder="4, 5, 6, 7"
                                className="w-full rounded-lg border border-amber-300 p-2 text-sm font-semibold bg-white"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Drag and Drop / Ordering */}
                {p.activity_type === 'drag_and_drop' && (
                  <div className="bg-emerald-50/50 p-4 rounded-xl border border-emerald-200 space-y-3">
                    <p className="text-xs font-bold text-emerald-900">Items to Order — enter each item, then set the correct sequence below.</p>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-emerald-800">Items (the student will arrange these):</label>
                      {(p.items || ['', '']).map((item, iIdx) => (
                        <div key={iIdx} className="flex items-center gap-2">
                          <span className="text-xs font-black text-slate-500 w-5">{iIdx + 1}.</span>
                          <input type="text" value={item}
                            onChange={(e) => { const it = [...(p.items || [])]; it[iIdx] = e.target.value; updatePracticeBlock(p.id, 'items', it); }}
                            placeholder={`Item ${iIdx + 1} (e.g. ሀ or Monday)`}
                            className="flex-1 rounded-lg border border-emerald-300 p-2 text-sm bg-white font-bold" />
                          {(p.items || []).length > 2 && (
                            <button onClick={() => { const it = p.items.filter((_, i) => i !== iIdx); updatePracticeBlock(p.id, 'items', it); }}
                              className="text-rose-400 hover:text-rose-600 p-1"><MdDelete /></button>
                          )}
                        </div>
                      ))}
                      <button onClick={() => updatePracticeBlock(p.id, 'items', [...(p.items || []), ''])}
                        className="text-xs font-bold text-emerald-700 hover:text-emerald-900 underline flex items-center gap-1">
                        <MdAdd className="text-sm" /> Add another item
                      </button>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-emerald-800 block mb-1">Correct Order (comma-separated, e.g. ሀ, ለ, ሐ):</label>
                      <input type="text" value={(p.correct_order || []).join(', ')}
                        onChange={(e) => updatePracticeBlock(p.id, 'correct_order', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                        placeholder="ሀ, ለ, ሐ, መ"
                        className="w-full rounded-lg border border-emerald-300 p-2 text-sm bg-white" />
                      <p className="text-xs text-emerald-700 mt-1">List the items in the correct sequence.</p>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <NavBack to={3} label="Back to Materials" />
            <NavNext to={5} label="Next: Quizzes and Checks" />
          </div>
        </div>
      )}

      {/* ── STEP 5: QUIZZES AND CHECKS ──────────────────────────────────── */}
      {step === 5 && (
        <div className="p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-xl font-black text-slate-800">Step 5: Quizzes and Checks</h3>
            <p className="mt-1 text-sm text-slate-500">Add an optional multiple-choice knowledge check. Questions are saved as a quiz with this lesson.</p>
          </div>
          <section className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50 p-5 sm:p-6">
            <h4 className="text-lg font-black text-slate-900">⚙️ Quiz Settings</h4>
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">Quiz Title *</label>
              <input required={quiz.questions.length > 0} value={quiz.title} onChange={(e) => setQuiz((q) => ({ ...q, title: e.target.value }))} placeholder="e.g. Letter A — Phonics Quiz" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm" />
            </div>
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">Description</label>
              <input value={quiz.description} onChange={(e) => setQuiz((q) => ({ ...q, description: e.target.value }))} placeholder="Brief description of the quiz" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm" />
            </div>
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">Instructions for Students</label>
              <textarea rows={3} value={quiz.instructions} onChange={(e) => setQuiz((q) => ({ ...q, instructions: e.target.value }))} placeholder="Read each question carefully and select the best answer." className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-2 text-xs font-bold text-slate-700">Time Limit (minutes)<input type="number" min="1" value={quiz.time_limit_minutes} onChange={(e) => setQuiz((q) => ({ ...q, time_limit_minutes: e.target.value }))} placeholder="e.g. 5" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label>
              <label className="space-y-2 text-xs font-bold text-slate-700">Attempts Allowed<input type="number" min="1" step="1" value={quiz.attempt_limit} onChange={(e) => setQuiz((q) => ({ ...q, attempt_limit: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label>
              <label className="space-y-2 text-xs font-bold text-slate-700">Passing Score (%)<input type="number" min="0" max="100" value={quiz.passing_score} onChange={(e) => setQuiz((q) => ({ ...q, passing_score: e.target.value }))} placeholder="e.g. 70" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label>
              <label className="space-y-2 text-xs font-bold text-slate-700">Max Score<input type="number" min="1" value={quiz.max_score} onChange={(e) => setQuiz((q) => ({ ...q, max_score: e.target.value }))} placeholder="Optional" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label>
            </div>
            <div className="grid gap-3 rounded-xl bg-white p-4 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={quiz.shuffle_questions} onChange={(e) => setQuiz((q) => ({ ...q, shuffle_questions: e.target.checked }))} /> Shuffle Questions</label>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={quiz.show_result_immediately} onChange={(e) => setQuiz((q) => ({ ...q, show_result_immediately: e.target.checked }))} /> Show Result Immediately</label>
              <label className="space-y-2 text-xs font-bold text-slate-700 sm:col-span-2">Status<select value={quiz.status} onChange={(e) => setQuiz((q) => ({ ...q, status: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal"><option value="active">Published</option><option value="inactive">Draft</option></select></label>
            </div>
          </section>
          <section className="space-y-5 rounded-2xl border border-blue-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-lg font-black text-slate-900">📝 Questions ({quizItemCount}) <span className="ml-2 text-sm font-normal text-slate-500">— Added below, saved with the quiz</span></h4>
              <button type="button" onClick={() => setQuizPreviewOpen((open) => !open)} className="rounded-xl bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-700">{quizPreviewOpen ? 'Hide Preview' : '👁 Preview'}</button>
            </div>
            {quiz.questions.length === 0 ? <div className="rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center"><div className="text-4xl">📝</div><p className="mt-2 font-semibold text-slate-700">No questions yet</p><p className="mt-1 text-sm text-slate-500">Write your first question below to get started.</p></div> : <ol className="space-y-2">{quiz.questions.map((question, index) => <li key={`${index}-${question.question_text}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="min-w-0"><strong>{index + 1}.</strong> {question.question_text}<span className="ml-2 text-xs text-slate-500">{GUIDED_QUIZ_TYPES.find((type) => type.value === question.question_type)?.label}</span></span><div className="flex shrink-0 gap-2"><button type="button" onClick={() => { setQuizDraft({ ...question, options: Array.isArray(question.options) ? question.options : ['', '', '', ''], pairs: question.options?.pairs || [{ question: '', answer: '' }, { question: '', answer: '' }] }); setEditingQuizQuestion({ index }); }} className="text-xs font-bold text-indigo-700">Edit</button><button type="button" onClick={() => setQuiz((state) => ({ ...state, questions: state.questions.filter((_, i) => i !== index) }))} className="text-xs font-bold text-rose-600">Remove</button></div></li>)}</ol>}
            {quizPreviewOpen && quiz.questions.length > 0 && <div className="space-y-3 rounded-xl bg-indigo-50 p-4"><h5 className="font-black text-indigo-950">{quiz.title || 'Quiz Preview'}</h5>{quiz.questions.map((question, index) => <div key={`preview-${index}`} className="rounded-lg bg-white p-3 text-sm"><p className="font-bold">{index + 1}. {question.question_text}</p>{question.question_type === 'mcq' && <ul className="mt-2 grid gap-1 sm:grid-cols-2">{question.options.map((option) => <li key={option} className={`rounded px-2 py-1 ${option === question.correct_answer ? 'bg-emerald-50 font-semibold text-emerald-800' : 'bg-slate-50'}`}>{option}</li>)}</ul>}{question.question_type === 'true_false' && <p className="mt-2 text-slate-600">True / False</p>}{question.question_type === 'matching' && <ul className="mt-2 space-y-1">{question.options.pairs.map((pair) => <li key={pair.question} className="text-slate-700">{pair.question} ↔ {pair.answer}</li>)}</ul>}{question.media_url && <a className="mt-2 inline-block text-indigo-600 underline" href={question.media_url} target="_blank" rel="noreferrer">Open question media</a>}</div>)}</div>}
          </section>

          <section className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50/60 p-5">
            <h4 className="flex items-center gap-2 text-lg font-black text-slate-900"><MdAdd className="text-indigo-600" /> {editingQuizQuestion ? 'Edit Question' : 'Add New Question'}</h4>
            <label className="block text-xs font-bold text-slate-700">Question Type</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {GUIDED_QUIZ_TYPES.map((type) => <button key={type.value} type="button" onClick={() => setQuizDraft((draft) => ({ ...draft, question_type: type.value, correct_answer: type.value === 'true_false' ? '' : draft.correct_answer }))} className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border-2 p-2 text-center text-xs font-bold ${quizDraft.question_type === type.value ? 'border-blue-500 bg-blue-500 text-white' : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300'}`}><span className="text-xl">{type.icon}</span>{type.label}</button>)}
            </div>
            {quizDraft.question_type !== 'matching' && <label className="block space-y-2 text-xs font-bold text-slate-700">Question Text *<textarea rows={2} value={quizDraft.question_text} onChange={(e) => setQuizDraft((draft) => ({ ...draft, question_text: e.target.value }))} placeholder="Write the question here" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label>}
            {quizDraft.question_type === 'mcq' && <div className="space-y-2"><p className="text-xs font-bold text-slate-700">Answer Choices · select the correct answer</p>{quizDraft.options.map((option, index) => <label key={index} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2"><input type="radio" name="guided-quiz-answer" checked={quizDraft.correct_answer === option && Boolean(option)} disabled={!option} onChange={() => setQuizDraft((draft) => ({ ...draft, correct_answer: option }))} /><input value={option} onChange={(e) => setQuizDraft((draft) => { const options = [...draft.options]; const old = options[index]; options[index] = e.target.value; return { ...draft, options, correct_answer: draft.correct_answer === old ? e.target.value : draft.correct_answer }; })} placeholder={`Choice ${index + 1}`} className="min-w-0 flex-1 border-0 p-2 text-sm focus:outline-none" /></label>)}</div>}
            {quizDraft.question_type === 'true_false' && <div className="flex gap-4">{['true', 'false'].map((answer) => <label key={answer} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold capitalize"><input type="radio" name="guided-true-false" checked={quizDraft.correct_answer === answer} onChange={() => setQuizDraft((draft) => ({ ...draft, correct_answer: answer }))} />{answer}</label>)}</div>}
            {quizDraft.question_type === 'matching' && <div className="space-y-2"><p className="text-xs font-bold text-slate-700">Matching items <span className="font-normal text-slate-500">· each complete row is one question; add at least two</span></p>{quizDraft.pairs.map((pair, index) => <div key={index} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto]"><input aria-label={`Item ${index + 1}`} value={pair.question} onChange={(e) => setQuizDraft((draft) => ({ ...draft, pairs: draft.pairs.map((item, i) => i === index ? { ...item, question: e.target.value } : item) }))} placeholder={`Item ${index + 1}`} className="rounded-xl border border-slate-200 bg-white p-3 text-sm" /><input aria-label={`Match for item ${index + 1}`} value={pair.answer} onChange={(e) => setQuizDraft((draft) => ({ ...draft, pairs: draft.pairs.map((item, i) => i === index ? { ...item, answer: e.target.value } : item) }))} placeholder={`Correct match for item ${index + 1}`} className="rounded-xl border border-slate-200 bg-white p-3 text-sm" />{quizDraft.pairs.length > 2 && <button type="button" aria-label={`Remove item ${index + 1}`} onClick={() => setQuizDraft((draft) => ({ ...draft, pairs: draft.pairs.filter((_, i) => i !== index) }))} className="rounded-lg px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50">Remove</button>}</div>)}<button type="button" onClick={() => setQuizDraft((draft) => ({ ...draft, pairs: [...draft.pairs, { question: '', answer: '' }] }))} className="text-xs font-bold text-indigo-700">+ Add Item</button></div>}
            {['fill_in_the_blank', 'short_answer', 'picture', 'audio'].includes(quizDraft.question_type) && <div className="grid gap-3 sm:grid-cols-2"><label className="block space-y-2 text-xs font-bold text-slate-700">Expected Answer *<input value={quizDraft.correct_answer} onChange={(e) => setQuizDraft((draft) => ({ ...draft, correct_answer: e.target.value }))} placeholder="Correct answer" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label>{['picture', 'audio'].includes(quizDraft.question_type) && <div className="space-y-2"><label className="block text-xs font-bold text-slate-700">Media URL or Upload *</label><input value={quizDraft.media_url} onChange={(e) => setQuizDraft((draft) => ({ ...draft, media_url: e.target.value }))} placeholder="Paste image or audio URL" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm" /><UploadButton accept={quizDraft.question_type === 'picture' ? 'image/*' : 'audio/*'} label={quizDraft.question_type === 'picture' ? 'Upload Picture' : 'Upload Audio'} onUploaded={(url) => setQuizDraft((draft) => ({ ...draft, media_url: url }))} /></div>}</div>}
            <div className="grid gap-3 sm:grid-cols-2"><label className="block space-y-2 text-xs font-bold text-slate-700">{quizDraft.question_type === 'matching' ? 'Points per matching item' : 'Points'}<input type="number" min="1" value={quizDraft.points} onChange={(e) => setQuizDraft((draft) => ({ ...draft, points: e.target.value }))} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label><label className="block space-y-2 text-xs font-bold text-slate-700">Explanation (optional)<input value={quizDraft.explanation} onChange={(e) => setQuizDraft((draft) => ({ ...draft, explanation: e.target.value }))} placeholder="Explain the answer" className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-normal" /></label></div>
            <button type="button" onClick={saveQuizQuestionDraft} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"><MdAdd /> {editingQuizQuestion ? 'Update Question' : 'Add Question'}</button>
          </section>
          <div className="flex justify-between border-t border-slate-100 pt-4"><NavBack to={4} label="Back to Activities" /><NavNext to={6} label="Next: Preview" validate={validateQuiz} /></div>
        </div>
      )}

      {/* ── STEP 6: PREVIEW ─────────────────────────────────────────────── */}
      {step === 6 && (
        <div className="p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-xl font-black text-slate-800">Step 6: Preview</h3>
              <p className="text-sm text-slate-500 mt-1">See the lesson exactly as the child will experience it.</p>
            </div>
            <span className="bg-amber-100 text-amber-900 px-3 py-1 rounded-full text-xs font-black">Interactive Test Mode</span>
          </div>

          {contentBlocks.length === 0 && materialBlocks.every((item) => !item.file_url) && practiceBlocks.length === 0 && quiz.questions.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 p-10 text-center text-slate-400">
              <p className="text-4xl mb-2">🎨</p>
              <p className="font-semibold">No content yet. Go back to Step 2 to add learning blocks.</p>
            </div>
          ) : (
            <div className="rounded-3xl border-4 border-amber-300 shadow-2xl overflow-hidden bg-slate-900/5 p-4">
              <BasicChildLessonExperience
                lesson={{
                  id: 'preview',
                  title: info.title || 'Untitled Lesson',
                  description: info.description || '',
                  learning_objectives: info.learning_objectives || '',
                  course_title: selectedCourse?.course_title || 'Preview',
                }}
                resources={buildPreviewResources()}
                progress={{ progress_percentage: 0 }}
                onResourceCompleted={() => {}}
                onFinishLesson={() => alert('Child completed the entire lesson preview! 🎉')}
              />
            </div>
          )}

          {quiz.questions.length > 0 && (
            <section className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
              <h4 className="font-black text-indigo-950">Quiz preview: {quiz.title || 'Untitled quiz'}</h4>
              {quiz.description && <p className="mt-1 text-sm text-indigo-800">{quiz.description}</p>}
              {quiz.instructions && <p className="mt-1 text-sm text-indigo-800">{quiz.instructions}</p>}
              <p className="mt-2 text-xs text-indigo-800">{quiz.time_limit_minutes ? `${quiz.time_limit_minutes} minute limit · ` : ''}{quiz.attempt_limit} attempt(s) · {quiz.shuffle_questions ? 'questions shuffled · ' : ''}{quiz.show_result_immediately ? 'results shown immediately' : 'results held for review'}</p>
              <ol className="mt-3 space-y-3">{quiz.questions.map((q, index) => <li key={`${index}-${q.question_text}`} className="rounded-xl bg-white p-3 text-sm"><p className="font-bold">{index + 1}. {q.question_text}</p>{q.question_type === 'mcq' && <ul className="mt-2 grid gap-1 sm:grid-cols-2">{q.options.map((option) => <li key={option} className={`rounded-lg px-2 py-1 ${option === q.correct_answer ? 'bg-emerald-50 font-semibold text-emerald-800' : 'bg-slate-50 text-slate-700'}`}>{option}{option === q.correct_answer ? ' · Correct answer' : ''}</li>)}</ul>}{q.question_type === 'true_false' && <p className="mt-2 text-slate-600">True / False · Answer: {q.correct_answer}</p>}{q.question_type === 'matching' && <ul className="mt-2 space-y-1">{q.options.pairs.map((pair) => <li key={pair.question}>{pair.question} ↔ {pair.answer}</li>)}</ul>}{['fill_in_the_blank', 'short_answer'].includes(q.question_type) && <p className="mt-2 text-slate-600">Expected answer: {q.correct_answer}</p>}{q.media_url && <a className="mt-2 inline-block text-indigo-600 underline" href={q.media_url} target="_blank" rel="noreferrer">Open question media</a>}</li>)}</ol>
            </section>
          )}

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <NavBack to={5} label="Back to Quizzes and Checks" />
            <NavNext to={7} label="Looks Great: Publish" />
          </div>
        </div>
      )}

      {/* ── STEP 7: SAVE & PUBLISH ──────────────────────────────────────── */}
      {step === 7 && (
        <div className="p-8 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-xl font-black text-slate-800">Step 7: Publish</h3>
            <p className="text-sm text-slate-500 mt-1">Everything will be saved to the database and linked to the child portal.</p>
          </div>

          <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 space-y-4">
            <h4 className="text-sm font-black uppercase tracking-wider text-slate-700">Lesson Summary</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              {[
                { label: 'Content Blocks', value: contentBlocks.length, color: 'orange' },
                { label: 'Practice Activities', value: practiceBlocks.length, color: 'emerald' },
                { label: 'Quiz Questions', value: quizItemCount, color: 'purple' },
                { label: 'File Materials', value: materialBlocks.filter((item) => item.file_url).length, color: 'blue' },
                { label: 'Duration', value: `${info.estimated_duration_minutes}m`, color: 'indigo' },
                { label: 'Total Steps', value: contentBlocks.length + practiceBlocks.length + quizItemCount, color: 'amber' },
              ].map((s) => (
                <div key={s.label} className="bg-white p-4 rounded-xl border border-slate-200">
                  <span className={`block text-2xl font-black text-${s.color}-600`}>{s.value}</span>
                  <span className="text-xs font-bold text-slate-500">{s.label}</span>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase">Publish Status</label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer bg-white p-3 rounded-xl border border-slate-200 flex-1 hover:border-emerald-500">
                  <input type="radio" name="pub_status" checked={status === 'active'} onChange={() => setStatus('active')} className="text-emerald-600" />
                  <div>
                    <span className="block text-sm font-black text-slate-800">Publish Immediately</span>
                    <span className="block text-xs text-slate-500">Visible to assigned children right away</span>
                  </div>
                </label>
                <label className="flex items-center gap-2 cursor-pointer bg-white p-3 rounded-xl border border-slate-200 flex-1 hover:border-slate-400">
                  <input type="radio" name="pub_status" checked={status === 'inactive'} onChange={() => setStatus('inactive')} className="text-slate-600" />
                  <div>
                    <span className="block text-sm font-black text-slate-800">Save as Draft</span>
                    <span className="block text-xs text-slate-500">Keep hidden from students until ready</span>
                  </div>
                </label>
              </div>
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <NavBack to={6} label="Back to Preview" />
            <button onClick={handleSaveAndPublish} disabled={saving}
              className="inline-flex items-center gap-2 px-8 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-base rounded-xl shadow-lg hover:scale-105 transition disabled:opacity-50">
              <MdSave className="text-xl" />
              <span>{saving ? 'Saving to Database…' : initialLessonId ? 'Save Guided Changes' : status === 'active' ? 'Publish Lesson Now' : 'Save as Draft'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ── Fidel Family Picker Modal ── */}
      {fidelPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black flex items-center gap-2">
                  <span>✨</span> Amharic Fidel Family Studio (የአማርኛ ፊደላት)
                </h3>
                <p className="text-xs text-amber-100 mt-0.5">
                  Select a base Fidel to preview and insert its complete 7-form family into your lesson.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFidelPickerOpen(false)}
                className="p-2 rounded-full hover:bg-white/20 transition text-white"
              >
                <MdClose className="text-xl" />
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="text-xs font-black uppercase tracking-wider text-slate-700 block mb-2">
                  1. Select Base Fidel (ፊደል ምረጥ):
                </label>
                <div className="flex flex-wrap gap-1.5 p-3 bg-slate-50 rounded-2xl border border-slate-200 max-h-48 overflow-y-auto">
                  {FIDEL_FAMILIES.map((fam) => {
                    const isSelected = fam.base === selectedFidelBase;
                    return (
                      <button
                        key={fam.base}
                        type="button"
                        onClick={() => setSelectedFidelBase(fam.base)}
                        className={`h-11 w-11 rounded-xl text-lg font-black transition flex items-center justify-center ${
                          isSelected
                            ? 'bg-amber-500 text-white shadow-md scale-105 ring-2 ring-amber-300'
                            : 'bg-white text-slate-800 border border-slate-200 hover:border-amber-400 hover:bg-amber-50'
                        }`}
                      >
                        {fam.base}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const currentFam = FIDEL_FAMILIES.find((f) => f.base === selectedFidelBase) || FIDEL_FAMILIES[0];
                return (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 pb-3">
                      <div>
                        <h4 className="text-base font-black text-amber-950 flex items-center gap-2">
                          <span className="text-2xl font-black text-amber-600 bg-white px-3 py-1 rounded-xl border border-amber-200">
                            {currentFam.base}
                          </span>
                          <span>የ{currentFam.base} ቤተሰብ — {currentFam.name}</span>
                        </h4>
                        <p className="text-xs text-amber-800 mt-1">
                          Consists of 7 phonetic forms: {currentFam.forms.map((f) => f.symbol).join(', ')}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => insertFidelFamilyBlocks(currentFam)}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white px-5 py-2.5 text-sm font-black shadow-md hover:scale-102 transition"
                      >
                        <span>⚡</span>
                        <span>Insert '{currentFam.base}' Family (7 Forms Unified in 1 Card)</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
                      {currentFam.forms.map((f, i) => (
                        <div
                          key={f.symbol}
                          className="bg-white rounded-xl p-3 border border-amber-200 text-center shadow-xs flex flex-col justify-between"
                        >
                          <div>
                            <span className="text-[10px] font-black uppercase text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">
                              {i + 1}. {f.order}
                            </span>
                            <div className="text-3xl font-black text-slate-800 my-2">{f.symbol}</div>
                            <div className="text-[11px] font-semibold text-slate-500">[{f.sound}]</div>
                            <div className="mt-1 text-xs font-bold text-amber-900 truncate" title={f.word}>
                              {f.word}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate" title={f.translation}>
                              {f.translation}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => insertSingleFidelCard(f, currentFam)}
                            className="mt-2 w-full text-[10px] font-bold py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg transition"
                          >
                            + Single Form
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ── English Alphabet Picker Modal ── */}
      {englishPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black flex items-center gap-2">
                  <span>🔤</span> English Alphabet Cards (A–Z)
                </h3>
                <p className="text-xs text-indigo-100 mt-0.5">
                  Click any letter to insert a learning card with symbol, word, and translation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnglishPickerOpen(false)}
                className="p-2 rounded-full hover:bg-white/20 transition text-white"
              >
                <MdClose className="text-xl" />
              </button>
            </div>

            <div className="p-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-[60vh] overflow-y-auto p-1">
                {ENGLISH_ALPHABET.map((item) => (
                  <button
                    key={item.letter}
                    type="button"
                    onClick={() => insertEnglishLetterCard(item)}
                    className="p-3 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-400 rounded-2xl text-center group transition shadow-xs"
                  >
                    <div className="text-2xl font-black text-indigo-600 group-hover:scale-110 transition">
                      {item.letter}
                    </div>
                    <div className="text-xs font-bold text-slate-800 mt-1 truncate">{item.word}</div>
                    <div className="text-[10px] text-slate-500 truncate">{item.translation}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Mathematics & Number Studio Modal ── */}
      {mathPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black flex items-center gap-2">
                  <span>🔢</span> Mathematics & Number Studio (የሂሳብና ቁጥሮች ማዕከል)
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Pick numbers (0–20), counting dots, geometric shapes, or math symbols to add to your lesson.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMathPickerOpen(false)}
                className="p-2 rounded-full hover:bg-white/20 transition text-white"
              >
                <MdClose className="text-xl" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Category tabs */}
              <div className="flex gap-2 border-b border-slate-200 pb-3">
                <button
                  type="button"
                  onClick={() => setMathTab('numbers')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition ${
                    mathTab === 'numbers'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  1️⃣ Numbers 0–20
                </button>
                <button
                  type="button"
                  onClick={() => setMathTab('shapes')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition ${
                    mathTab === 'shapes'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  🔺 Shapes & Geometry
                </button>
                <button
                  type="button"
                  onClick={() => setMathTab('operations')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition ${
                    mathTab === 'operations'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  ➕ Operations (+, −, =, ×, ÷)
                </button>
              </div>

              {/* Numbers tab */}
              {mathTab === 'numbers' && (
                <div className="space-y-4">
                  {/* Quick batch insert */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs">
                    <span className="font-bold text-emerald-950">Quick Batch Sequence:</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => insertNumberSequence(5)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg transition shadow-2xs"
                      >
                        ⚡ Insert 1 to 5 (5 Cards)
                      </button>
                      <button
                        type="button"
                        onClick={() => insertNumberSequence(10)}
                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-lg transition shadow-2xs"
                      >
                        ⚡ Insert 1 to 10 (10 Cards)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 max-h-[50vh] overflow-y-auto p-1">
                    {MATH_NUMBERS.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => insertMathCard(item)}
                        className="p-3 bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-400 rounded-2xl text-center group transition shadow-xs flex flex-col justify-between"
                      >
                        <div className="text-3xl font-black text-emerald-700 group-hover:scale-110 transition">
                          {item.symbol}
                        </div>
                        <div className="text-xs font-bold text-slate-800 mt-1">{item.word}</div>
                        <div className="text-[10px] text-emerald-800 font-semibold">{item.amharic}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{item.dots}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Shapes tab */}
              {mathTab === 'shapes' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-h-[50vh] overflow-y-auto p-1">
                  {MATH_SHAPES.map((item) => (
                    <button
                      key={item.word}
                      type="button"
                      onClick={() => insertMathCard(item)}
                      className="p-4 bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-400 rounded-2xl text-center group transition shadow-xs space-y-1.5"
                    >
                      <div className="text-4xl group-hover:scale-115 transition drop-shadow-2xs">{item.symbol}</div>
                      <div className="text-sm font-black text-slate-900">{item.word}</div>
                      <div className="text-xs font-bold text-emerald-800">{item.amharic}</div>
                      <div className="text-[10px] text-slate-500 leading-tight">{item.desc}</div>
                    </button>
                  ))}
                </div>
              )}

              {/* Operations tab */}
              {mathTab === 'operations' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[50vh] overflow-y-auto p-1">
                  {MATH_OPERATIONS.map((item) => (
                    <button
                      key={item.word}
                      type="button"
                      onClick={() => insertMathCard(item)}
                      className="p-4 bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-400 rounded-2xl text-center group transition shadow-xs space-y-1.5"
                    >
                      <div className="text-3xl font-black text-emerald-600 group-hover:scale-110 transition">{item.symbol}</div>
                      <div className="text-xs font-black text-slate-900">{item.word}</div>
                      <div className="text-[11px] font-bold text-emerald-800">{item.amharic}</div>
                      <div className="text-[10px] text-slate-500 leading-tight">{item.desc}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Science & General Knowledge Studio Modal ── */}
      {sciencePickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-purple-600 to-pink-600 px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black flex items-center gap-2">
                  <span>🌍</span> Science & General Knowledge Studio (አካባቢ ሳይንስና አጠቃላይ እውቀት)
                </h3>
                <p className="text-xs text-purple-100 mt-0.5">
                  Pick colors, animals, human body parts, or everyday objects to add rich visual cards.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSciencePickerOpen(false)}
                className="p-2 rounded-full hover:bg-white/20 transition text-white"
              >
                <MdClose className="text-xl" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Category tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
                <button
                  type="button"
                  onClick={() => setScienceTab('colors')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition ${
                    scienceTab === 'colors'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  🎨 Colors (ቀለማት)
                </button>
                <button
                  type="button"
                  onClick={() => setScienceTab('animals')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition ${
                    scienceTab === 'animals'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  🦁 Animals (እንስሳት)
                </button>
                <button
                  type="button"
                  onClick={() => setScienceTab('body')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition ${
                    scienceTab === 'body'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  👁️ Body Parts (የሰውነት ክፍሎች)
                </button>
                <button
                  type="button"
                  onClick={() => setScienceTab('nature')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition ${
                    scienceTab === 'nature'
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  🍎 Nature & Objects (ፍራፍሬዎችና ተፈጥሮ)
                </button>
              </div>

              {/* Items grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[55vh] overflow-y-auto p-1">
                {(scienceTab === 'colors'
                  ? SCIENCE_COLORS
                  : scienceTab === 'animals'
                  ? SCIENCE_ANIMALS
                  : scienceTab === 'body'
                  ? SCIENCE_BODY_PARTS
                  : SCIENCE_NATURE_FOOD
                ).map((item) => (
                  <button
                    key={item.word}
                    type="button"
                    onClick={() => insertScienceCard(item)}
                    className="p-3.5 bg-slate-50 hover:bg-purple-50 border border-slate-200 hover:border-purple-400 rounded-2xl text-center group transition shadow-xs space-y-1"
                  >
                    <div className="text-3xl group-hover:scale-115 transition">{item.symbol}</div>
                    <div className="text-xs font-black text-slate-900">{item.word}</div>
                    <div className="text-[11px] font-bold text-purple-700">{item.amharic}</div>
                    <div className="text-[10px] text-slate-400 leading-tight line-clamp-2">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
