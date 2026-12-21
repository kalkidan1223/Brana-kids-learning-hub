import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import axiosClient from '../../api/axiosClient';
import { resolveFileUrl } from '../../utils/fileUrl';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// ============================================
// HELPERS
// ============================================
function getYouTubeId(url) {
  if (!url) return '';
  if (url.includes('youtube.com/embed/')) return url.split('embed/')[1]?.split('?')[0] || '';
  if (url.includes('youtube.com/watch?v=')) return url.split('watch?v=')[1]?.split('&')[0] || '';
  if (url.includes('youtu.be/')) return url.split('youtu.be/')[1]?.split('?')[0] || '';
  return '';
}

function getYouTubeEmbedUrl(url) {
  const id = getYouTubeId(url);
  return id ? `https://www.youtube.com/embed/${id}` : url;
}

// Loads the YouTube IFrame API once and shares the promise between viewers.
let ytApiPromise = null;
function loadYouTubeApi() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previous === 'function') previous();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

// Genuine watch tracking shared by native <video> and the YouTube player.
// Only contiguous spans of real playback are reported, so seeking forward or
// leaving the tab never counts as watched (prompt section 10).
function useGenuineWatch(resourceId, onCompleted) {
  const [progress, setProgress] = useState({
    watch_percentage: 0,
    watched_seconds: 0,
    duration_seconds: 0,
    current_position_seconds: 0,
    required_percentage: 100,
    completed: false,
  });
  const accStartRef = useRef(null);
  const hiddenRef = useRef(typeof document !== 'undefined' ? document.hidden : false);
  const completionNotifiedRef = useRef(false);

  useEffect(() => {
    const onVisibility = () => {
      hiddenRef.current = document.hidden;
      if (document.hidden) accStartRef.current = null;
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const send = useCallback(async (from, to, current, duration, ended = false) => {
    if (!(to >= from)) return;
    try {
      const { data } = await axiosClient.post(`/child/learning/progress/video/${resourceId}`, {
        current_position_seconds: current,
        duration_seconds: duration,
        position: { from, to },
        ended,
      });
      if (data?.progress) {
        setProgress(data.progress);
        if (data.progress.completed && onCompleted && !completionNotifiedRef.current) {
          completionNotifiedRef.current = true;
          onCompleted();
        }
      }
    } catch (err) {
      // Locked step or offline: keep playing, just do not record.
    }
  }, [resourceId, onCompleted]);

  const tick = useCallback((current, duration, playing) => {
    if (!playing || hiddenRef.current) { accStartRef.current = null; return; }
    const start = accStartRef.current;
    if (start == null) { accStartRef.current = current; return; }
    const delta = current - start;
    if (delta < 0 || delta > 5) { accStartRef.current = current; return; } // seek / stall
    if (delta >= 2) {
      accStartRef.current = current;
      send(start, current, current, duration);
    }
  }, [send]);

  const flush = useCallback((current, duration, ended = false) => {
    const start = accStartRef.current;
    accStartRef.current = null;
    if (!Number.isFinite(current) || !Number.isFinite(duration) || duration <= 0) return;
    if (start != null) {
      const delta = current - start;
      if (delta > 0 && delta <= 15) {
        send(start, current, current, duration, ended);
        return;
      }
    }
    if (current > 0) {
      send(current, current, current, duration, ended);
    }
  }, [send]);

  const reset = useCallback(() => { accStartRef.current = null; }, []);

  useEffect(() => { completionNotifiedRef.current = false; }, [resourceId]);

  return { progress, setProgress, tick, flush, reset };
}

export default function LessonResourceViewer({ resource, onCompleted }) {
  const { resource_type, resource_id } = resource;

  switch (resource_type) {
    case 'video':
      return <VideoResourceViewer resourceId={resource_id} onCompleted={onCompleted} />;
    case 'material':
      return <MaterialResourceViewer resourceId={resource_id} onCompleted={onCompleted} />;
    case 'activity':
      return <ActivityResourceViewer resourceId={resource_id} onCompleted={onCompleted} />;
    case 'quiz':
      return <QuizResourceViewer resourceId={resource_id} onCompleted={onCompleted} />;
    default:
      return <div className="text-center text-gray-600">Unknown resource type</div>;
  }
}
// ============================================
// VIDEO RESOURCE VIEWER
// ============================================
export function VideoResourceViewer({ resourceId, onCompleted }) {
  const [videoData, setVideoData] = useState(null);
  const [loading, setLoading] = useState(true);
  const { progress, setProgress, tick, flush, reset } = useGenuineWatch(resourceId, onCompleted);
  const ytPlayerRef = useRef(null);
  const ytTimerRef = useRef(null);
  const nativeSeekedRef = useRef(false);

  useEffect(() => {
    nativeSeekedRef.current = false;
    fetchVideoDetails();
  }, [resourceId]);

  // Reset the on-screen percentage when switching videos.
  useEffect(() => { reset(); }, [resourceId, reset]);

  const fetchVideoDetails = async () => {
    try {
      const response = await axiosClient.get(`/child/learning/resources/video/${resourceId}`);
      setVideoData(response.data);
      if (response.data.progress) setProgress((p) => ({ ...p, ...response.data.progress }));
    } catch (err) {
      console.error('Failed to load video:', err);
    } finally {
      setLoading(false);
    }
  };

  const videoUrl = videoData?.resource?.video_url || '';
  const isYouTube = /youtube\.com|youtu\.be/.test(videoUrl);
  const isVimeo = /vimeo\.com/.test(videoUrl);
  const isUpload = videoData?.resource?.source_type === 'upload' || videoUrl.startsWith('/uploads/');
  const isDirectVideo = /\.(mp4|webm|ogg|mov)(\?|$)/i.test(videoUrl);
  const isNative = isUpload || isDirectVideo;

  // --- Native uploaded video ---
  const handleNativeLoadedMetadata = (e) => {
    if (nativeSeekedRef.current) return;
    nativeSeekedRef.current = true;
    const resumePos = Number(videoData?.progress?.current_position_seconds ?? videoData?.progress?.last_position_seconds ?? 0);
    if (resumePos > 0 && e.target.duration > resumePos) {
      e.target.currentTime = resumePos;
    }
  };

  const handleNativeTimeUpdate = (e) => {
    const v = e.target;
    if (v.duration > 0) tick(v.currentTime, v.duration, !v.paused);
  };

  const handleNativePauseOrEnd = (e, ended = false) => {
    const v = e.target;
    if (v.duration > 0) {
      flush(v.currentTime, v.duration, ended);
    } else {
      reset();
    }
  };

  // --- YouTube player (real playback time, not iframe presence) ---
  useEffect(() => {
    if (!isYouTube || !videoData?.resource?.video_url) return undefined;
    let cancelled = false;
    const savedStart = Math.floor(
      videoData?.progress?.current_position_seconds ??
      videoData?.progress?.last_position_seconds ??
      0
    );

    loadYouTubeApi().then((YT) => {
      if (cancelled || !YT) return;
      const id = getYouTubeId(videoData.resource.video_url);
      ytPlayerRef.current = new YT.Player('yt-player-' + resourceId, {
        videoId: id,
        playerVars: { rel: 0, modestbranding: 1, start: savedStart },
        events: {
          onStateChange: (event) => {
            if (event.data === 1) {
              const player = ytPlayerRef.current;
              if (player && typeof player.getCurrentTime === 'function') {
                tick(player.getCurrentTime(), player.getDuration(), true);
              }
              if (ytTimerRef.current) clearInterval(ytTimerRef.current);
              ytTimerRef.current = setInterval(() => {
                const player = ytPlayerRef.current;
                if (!player || typeof player.getCurrentTime !== 'function') return;
                tick(player.getCurrentTime(), player.getDuration(), true);
              }, 3000);
            } else {
              if (ytTimerRef.current) {
                clearInterval(ytTimerRef.current);
                ytTimerRef.current = null;
              }
              const player = ytPlayerRef.current;
              if ((event.data === 2 || event.data === 0) && player && typeof player.getCurrentTime === 'function') {
                flush(player.getCurrentTime(), player.getDuration(), event.data === 0);
              } else {
                reset();
              }
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
      if (ytTimerRef.current) {
        clearInterval(ytTimerRef.current);
        ytTimerRef.current = null;
      }
      const player = ytPlayerRef.current;
      if (player && typeof player.getCurrentTime === 'function') {
        try {
          flush(player.getCurrentTime(), player.getDuration());
        } catch (e) {}
      }
      if (player && typeof player.destroy === 'function') {
        player.destroy();
      }
    };
  }, [isYouTube, resourceId, videoData?.resource?.video_url, tick, flush, reset]);

  // --- Vimeo player (real playback time via the Vimeo Player SDK) ---
  const vimeoPlayerRef = useRef(null);
  const vimeoTimerRef = useRef(null);
  useEffect(() => {
    if (!isVimeo || !videoData?.resource?.video_url) return undefined;
    let cancelled = false;
    const script = document.createElement('script');
    script.src = 'https://player.vimeo.com/api/player.js';
    script.async = true;
    script.onload = () => {
      if (cancelled || !window.Vimeo) return;
      const iframe = document.getElementById('vimeo-player-' + resourceId);
      if (!iframe) return;
      const player = new window.Vimeo.Player(iframe);
      vimeoPlayerRef.current = player;
      player.on('play', () => {
        vimeoTimerRef.current = setInterval(async () => {
          try {
            const [seconds, duration] = await Promise.all([player.getCurrentTime(), player.getDuration()]);
            tick(seconds, duration, true);
          } catch (e) {}
        }, 3000);
      });
      player.on('pause', () => { if (vimeoTimerRef.current) { clearInterval(vimeoTimerRef.current); vimeoTimerRef.current = null; } reset(); });
      player.on('ended', async () => {
        if (vimeoTimerRef.current) { clearInterval(vimeoTimerRef.current); vimeoTimerRef.current = null; }
        try {
          const [current, duration] = await Promise.all([player.getCurrentTime(), player.getDuration()]);
          flush(current, duration, true);
        } catch (e) {
          reset();
        }
      });
    };
    document.head.appendChild(script);
    return () => {
      cancelled = true;
      if (vimeoTimerRef.current) clearInterval(vimeoTimerRef.current);
    };
  }, [isVimeo, resourceId, videoData?.resource?.video_url, flush, reset]);

  if (loading) {
    return <div className="text-center py-8"><div className="text-4xl animate-bounce">📺</div></div>;
  }

  const required = progress.required_percentage || 100;
  const isComplete = progress.completed === true;
  const pct = Math.min(100, Math.round(progress.watch_percentage || 0));
  // Uploaded videos are stored as `/uploads/...`; resolve against the API origin.
  const videoSrc = resolveFileUrl(videoData?.resource?.video_url || '');

  return (
    <div className="space-y-4">
      <div className="bg-black rounded-2xl overflow-hidden aspect-video">
        {videoData?.resource?.video_url ? (
          isYouTube ? (
            <div id={'yt-player-' + resourceId} className="w-full h-full" />
          ) : isVimeo ? (
            <iframe
              id={'vimeo-player-' + resourceId}
              src={'https://player.vimeo.com/video/' + (videoUrl.match(/vimeo\.com\/(?:video\/)?(\d+)/) || [])[1]}
              className="w-full h-full"
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
            />
          ) : isNative ? (
            <video
              controls
              className="w-full h-full"
              src={videoSrc}
              onLoadedMetadata={handleNativeLoadedMetadata}
              onTimeUpdate={handleNativeTimeUpdate}
              onPause={handleNativePauseOrEnd}
              onEnded={(e) => handleNativePauseOrEnd(e, true)}
              onSeeking={reset}
            >
              Your browser does not support the video tag.
            </video>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white p-4 text-center">
              <p>This video is hosted externally. Open it to watch; progress tracking is not available for this provider.</p>
            </div>
          )
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white">
            <p>Video not available</p>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl p-6 border-2 border-gray-200">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-lg font-black text-gray-800">📺 Watch Progress</h4>
          <span className="text-2xl font-black text-green-600">{pct}%</span>
        </div>

        <div className="w-full bg-gray-200 h-4 rounded-full overflow-hidden mb-3">
          <div
            className="bg-gradient-to-r from-green-500 to-emerald-500 h-full rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        {isComplete ? (
          <div className="bg-green-50 border-2 border-green-300 rounded-xl p-4 text-center">
            <div className="text-3xl mb-2">🎉</div>
            <p className="text-lg font-black text-green-700">Great Job!</p>
            <p className="text-sm font-medium text-green-600">You completed the video!</p>
          </div>
        ) : (
          <div className="bg-green-50 border-2 border-green-200 rounded-xl p-4 text-center">
            <p className="text-sm font-bold text-green-700">
              Watch at least {required}% of the video to continue. Progress counts only while the video is really playing.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
// ============================================
// MATERIAL RESOURCE VIEWER
// ============================================
function MaterialResourceViewer({ resourceId, onCompleted }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewPct, setViewPct] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [readPages, setReadPages] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [textReadSeconds, setTextReadSeconds] = useState(0);
  const [requiredTextSeconds, setRequiredTextSeconds] = useState(0);
  const [totalReadingSeconds, setTotalReadingSeconds] = useState(0);
  const [readerError, setReaderError] = useState('');
  const [textAtBottom, setTextAtBottom] = useState(false);
  const readerRef = useRef(null);
  const bottomRef = useRef(false);
  const completedRef = useRef(false);
  const onCompletedRef = useRef(onCompleted);
  const listenedRef = useRef(0);
  const lastTimeRef = useRef(0);
  const reportedRef = useRef(0);

  useEffect(() => { fetchMaterial(); }, [resourceId]);
  useEffect(() => { onCompletedRef.current = onCompleted; }, [onCompleted]);

  const fetchMaterial = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.get(`/child/learning/resources/material/${resourceId}`);
      setData(res.data);
      const p = res.data.progress || {};
      setViewPct(Math.min(100, Math.round(Number(p.view_percentage ?? p.progress_percentage ?? 0))));
      setCompleted(!!p.completed);
      completedRef.current = !!p.completed;
      setReadPages(p.read_pages || []);
      setTotalPages(Number(p.total_pages || 0));
      setTextReadSeconds(Number(p.read_seconds || 0));
      setRequiredTextSeconds(Number(p.required_read_seconds || 0));
      setTotalReadingSeconds(Number(p.total_reading_seconds || 0));
    } catch (err) {
      setReaderError(err.response?.data?.error || 'This learning material could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const report = useCallback(async (payload) => {
    try {
      const { data: res } = await axiosClient.post(`/child/learning/progress/material/${resourceId}`, payload);
      const p = res.progress || {};
      setViewPct(Math.min(100, Math.round(Number(p.view_percentage ?? p.progress_percentage ?? 0))));
      setReadPages(p.read_pages || []);
      setTotalPages(Number(p.total_pages || 0));
      setTextReadSeconds(Number(p.read_seconds || 0));
      setRequiredTextSeconds(Number(p.required_read_seconds || 0));
      setTotalReadingSeconds(Number(p.total_reading_seconds || 0));
      setCompleted(!!p.completed);
      if (p.completed && !completedRef.current) {
        completedRef.current = true;
        onCompletedRef.current?.();
      }
      setReaderError('');
    } catch (err) {
      const serverMessage = err.response?.data?.error || '';
      if (/viewPct is not defined/i.test(serverMessage)) {
        setReaderError('We could not save your reading progress just now. Please try again in a moment.');
      } else {
        setReaderError('We could not save your reading progress just now. Check your connection and try again.');
      }
    }
  }, [resourceId]);

  const material = data?.resource || {};
  const type = (material.material_type || material.type || '').toLowerCase();
  const fileUrl = resolveFileUrl(material.file_url);
  const isPdf = type === 'pdf' || /\.pdf(?:$|\?)/i.test(material.file_url || '');
  const textContent = material.content || material.text_content || '';
  const reportVisiblePdfPage = useCallback((pageNumber, pageCount, pageWordCount, requiredTotalSeconds) => report({
    reading_key: `pdf:${pageNumber}`,
    total_pages: pageCount,
    page_word_count: pageWordCount,
    total_reading_seconds: requiredTotalSeconds,
  }), [report]);
  const reconcilePdfProgress = useCallback((pageCount, requirements, requiredTotalSeconds) => {
    const savedSegments = data?.progress?.reading_segments || [];
    const secondsByPage = new Map(savedSegments
      .filter((segment) => segment.segment_key.startsWith('pdf:'))
      .map((segment) => [Number(segment.segment_key.slice(4)), Number(segment.active_seconds || 0)]));
    const completedPages = [];
    let trackedSeconds = 0;
    for (let page = 1; page <= pageCount; page += 1) {
      const requirement = requirements[page] || { requiredSeconds: 15 };
      const activeSeconds = secondsByPage.get(page) || 0;
      trackedSeconds += Math.min(activeSeconds, requirement.requiredSeconds);
      if (activeSeconds >= requirement.requiredSeconds) completedPages.push(page);
    }
    const allPagesComplete = completedPages.length === pageCount;
    setReadPages(completedPages);
    setTotalPages(pageCount);
    setTextReadSeconds(trackedSeconds);
    setTotalReadingSeconds(requiredTotalSeconds);
    setViewPct(allPagesComplete ? 100 : trackedSeconds > 0
      ? Math.max(1, Math.min(99, Math.round((trackedSeconds / requiredTotalSeconds) * 100)))
      : 0);
    setCompleted(allPagesComplete);
    completedRef.current = allPagesComplete;
  }, [data]);
  // PdfMaterialReader renders its own loading/decoding error. Keep this callback
  // separate so report() can show heartbeat/progress API errors in the parent UI.
  const pdfReadError = useCallback(() => {}, []);

  // Heartbeats are only accepted by the server while this reader is visible.
  useEffect(() => {
    if (!data || completed || isPdf || ['audio', 'video'].includes(type)) return undefined;
    const node = readerRef.current;
    if (!node) return undefined;
    const key = textContent ? 'text' : type === 'image' ? 'image' : 'document';
    const heartbeat = () => {
      const rect = node.getBoundingClientRect();
      if (!document.hidden && rect.bottom > 0 && rect.top < window.innerHeight) {
        report({ reading_key: key, scroll_complete: bottomRef.current });
      }
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 5000);
    const visibility = () => { if (!document.hidden) heartbeat(); };
    document.addEventListener('visibilitychange', visibility);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', visibility); };
  }, [data, completed, isPdf, type, textContent]);

  useEffect(() => {
    const node = readerRef.current;
    if (!node || !textContent || isPdf || node.scrollHeight > node.clientHeight + 12) return;
    bottomRef.current = true;
    setTextAtBottom(true);
    report({ reading_key: 'text', scroll_complete: true });
  }, [data, textContent, isPdf, report]);

  const handleTextScroll = (event) => {
    const node = event.currentTarget;
    if (node.scrollTop + node.clientHeight >= node.scrollHeight - 12 && !bottomRef.current) {
      bottomRef.current = true;
      setTextAtBottom(true);
      report({ reading_key: 'text', scroll_complete: true });
    }
  };

  const handleAudioTime = (event) => {
    const audio = event.target;
    if (audio.paused || audio.duration <= 0) return;
    const delta = audio.currentTime - lastTimeRef.current;
    if (delta > 0 && delta <= 2) listenedRef.current += delta;
    lastTimeRef.current = audio.currentTime;
    if (listenedRef.current - reportedRef.current >= 5) {
      reportedRef.current = listenedRef.current;
      report({ reading_key: 'audio' });
    }
  };

  if (loading) return <div className="py-8 text-center"><div className="text-4xl animate-bounce">??</div><p>Getting your learning material...</p></div>;

  const pct = Math.min(100, Math.round(viewPct));
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border-2 border-green-200 bg-gradient-to-br from-green-50 to-emerald-50 p-6">
        <h3 className="mb-3 flex items-center gap-2 text-xl font-black text-gray-800">{material.title || 'Learning material'}</h3>
        {material.description && <p className="mb-4 text-sm font-medium text-gray-600">{material.description}</p>}

        {isPdf && fileUrl && <div ref={readerRef}>
          <PdfMaterialReader
            resourceId={resourceId}
            title={material.title || 'PDF reading'}
            readPages={readPages}
            totalPages={totalPages}
            onVisiblePage={reportVisiblePdfPage}
            onDocumentLoaded={reconcilePdfProgress}
            onError={pdfReadError}
          />
          <p className="mt-3 text-center text-sm font-bold text-slate-600">Read every page here. Scrolling alone does not complete a page.</p>
        </div>}

        {type === 'audio' && fileUrl && <audio controls className="w-full" src={fileUrl} onTimeUpdate={handleAudioTime} onPause={() => { lastTimeRef.current = 0; }} />}
        {type === 'video' && fileUrl && <video controls className="w-full rounded-xl" src={fileUrl} />}
        {type === 'image' && fileUrl && <div ref={readerRef}><img src={fileUrl} alt={material.title || 'Learning illustration'} className="mx-auto max-h-[560px] rounded-xl border shadow-md" /></div>}

        {textContent && <div
          ref={!isPdf ? readerRef : undefined}
          onScroll={handleTextScroll}
          className="mt-4 max-h-[520px] overflow-y-auto rounded-2xl border-2 border-indigo-100 bg-white p-6 text-base font-medium leading-relaxed text-slate-800 whitespace-pre-wrap shadow-sm"
        >{textContent}</div>}

        {type === 'document' || type === 'presentation' ? <div ref={readerRef} className="mt-4 rounded-xl border-2 border-slate-200 bg-white p-6 text-center">
          <p className="font-bold text-slate-800">{material.title || 'Document'}</p>
          <p className="mt-2 text-sm text-slate-600">This file cannot be read inside the lesson. Ask your teacher to provide a PDF or text version so your reading progress can be tracked.</p>
        </div> : null}

        {Array.isArray(material.metadata?.cards) && <div className="my-4 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {material.metadata.cards.map((card, index) => <div key={index} className="rounded-2xl border-2 border-amber-200 bg-white p-6 text-center shadow-md">
            {card.symbol && <div className="mb-2 text-5xl font-black text-amber-600">{card.symbol}</div>}
            {card.word && <div className="text-2xl font-bold text-slate-800">{card.word}</div>}
            {card.translation && <div className="mt-1 text-sm font-semibold text-slate-500">{card.translation}</div>}
          </div>)}
        </div>}
        {!fileUrl && !textContent && !material.metadata?.cards && <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-8 text-center font-bold text-amber-900">Material content is not available. Please ask your teacher for help.</div>}
        {readerError && <div role="status" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-900">{readerError}</div>}
      </section>

      <section className="rounded-2xl border-2 border-gray-200 bg-white p-6">
        <div className="mb-3 flex items-center justify-between"><h4 className="text-lg font-black text-gray-800">Reading progress</h4><span className="text-2xl font-black text-green-600">{pct}%</span></div>
        <div className="mb-3 h-4 w-full overflow-hidden rounded-full bg-gray-200"><div className="h-full bg-gradient-to-r from-green-500 to-emerald-600 transition-all duration-500" style={{ width: `${pct}%` }} /></div>
        {completed ? <div className="rounded-xl border-2 border-green-300 bg-green-50 p-4 text-center"><p className="text-lg font-black text-green-700">Excellent! You finished this material.</p></div> : <div className="rounded-xl border-2 border-green-200 bg-green-50 p-4 text-center text-sm font-bold text-green-800">
          {isPdf ? `Reading time: ${textReadSeconds} / ${totalReadingSeconds || '...'} seconds. ${readPages.length} / ${totalPages || '...'} pages finished.` : textContent ? `Read the text and scroll to the end. ${textReadSeconds} / ${requiredTextSeconds} seconds${textAtBottom ? ' - end reached' : ''}.` : type === 'audio' ? 'Listen to the audio in the lesson to finish.' : type === 'image' ? 'Look at the picture for a little while to finish.' : 'Read this material in the lesson to continue.'}
        </div>}
      </section>
    </div>
  );
}

function PdfMaterialReader({ resourceId, title, readPages, onVisiblePage, onDocumentLoaded, onError }) {
  const containerRef = useRef(null);
  const [pages, setPages] = useState([]);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [rendered, setRendered] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pageRequirements, setPageRequirements] = useState({});
  const [totalReadingSeconds, setTotalReadingSeconds] = useState(0);
  const pdfRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let pdfDocument;
    setPages([]);
    setError(false);
    setErrorMessage('');
    setRendered(false);
    setPageRequirements({});
    setTotalReadingSeconds(0);
    (async () => {
      try {
        const response = await axiosClient.get(`/child/learning/resources/material/${resourceId}/pdf`, { responseType: 'arraybuffer' });
        let pdf;
        try {
          pdf = await pdfjsLib.getDocument({ data: new Uint8Array(response.data) }).promise;
        } catch (parseError) {
          throw Object.assign(new Error('The linked file downloaded, but it is not a readable PDF.'), { cause: parseError, isPdfParseError: true });
        }
        pdfDocument = pdf;
        pdfRef.current = pdf;
        if (cancelled) return;
        const pageNumbers = Array.from({ length: pdf.numPages }, (_, index) => index + 1);
        const requirements = await Promise.all(pageNumbers.map(async (pageNumber) => {
          try {
            const page = await pdf.getPage(pageNumber);
            const text = await page.getTextContent();
            const wordCount = text.items.map((item) => item.str || '').join(' ').trim().split(/\s+/).filter(Boolean).length;
            const requiredSeconds = wordCount === 0 ? 15 : wordCount <= 30 ? 5 : wordCount <= 100 ? 10 : 15;
            return [pageNumber, { wordCount, requiredSeconds }];
          } catch {
            return [pageNumber, { wordCount: 0, requiredSeconds: 15 }];
          }
        }));
        if (cancelled) return;
        const requirementMap = Object.fromEntries(requirements);
        const requiredTotalSeconds = requirements.reduce((sum, [, item]) => sum + item.requiredSeconds, 0);
        setPageRequirements(requirementMap);
        setTotalReadingSeconds(requiredTotalSeconds);
        onDocumentLoaded(pdf.numPages, requirementMap, requiredTotalSeconds);
        setPages(pageNumbers);
      } catch (loadError) {
        if (cancelled) return;
        const status = loadError.response?.status;
        const message = loadError.isPdfParseError
          ? 'The file downloaded, but it is damaged or is not a PDF. Ask your teacher to upload a valid PDF.'
          : status === 401
            ? 'Your learning session expired. Sign in again, then reopen this lesson.'
            : status === 403
              ? 'This lesson is not currently available to this learner. Ask your teacher for help.'
              : status === 404
                ? 'The PDF preview endpoint is missing. Restart the backend, refresh this page, and try again.'
                : status
                  ? `The PDF service returned error ${status}. Try again; if it continues, ask your teacher to upload the PDF directly.`
                  : 'The PDF could not be reached. Check that the backend is running and your connection is available, then try again.';
        setError(true);
        setErrorMessage(message);
        onError(message);
      }
    })();
    return () => { cancelled = true; pdfRef.current = null; pdfDocument?.destroy(); };
  }, [resourceId, loadAttempt, onDocumentLoaded]);

  useEffect(() => {
    let cancelled = false;
    const pdf = pdfRef.current;
    if (!pdf || !pages.length) return undefined;
    Promise.all(pages.map(async (pageNumber) => {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;
      const scale = Math.min(1.6, Math.max(0.8, (containerRef.current?.clientWidth || 760) / page.getViewport({ scale: 1 }).width));
      const viewport = page.getViewport({ scale });
      const canvas = containerRef.current?.querySelector(`[data-pdf-page="${pageNumber}"] canvas`);
      if (!canvas || cancelled) return;
      const context = canvas.getContext('2d');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: context, viewport }).promise;
    })).then(() => { if (!cancelled) setRendered(true); }).catch(() => {
      if (!cancelled) {
        const message = 'The PDF downloaded, but its pages could not be drawn. Try loading it again or ask your teacher for a fresh PDF.';
        setErrorMessage(message);
        setError(true);
        onError(message);
      }
    });
    return () => { cancelled = true; };
  }, [pages, resourceId]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !pages.length || !rendered) return undefined;
    const visiblePages = new Set();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const pageNumber = Number(entry.target.dataset.pdfPage);
        if (entry.isIntersecting) {
          visiblePages.add(pageNumber);
          const requirement = pageRequirements[pageNumber] || { wordCount: 0, requiredSeconds: 15 };
          onVisiblePage(pageNumber, pages.length, requirement.wordCount, totalReadingSeconds);
        } else visiblePages.delete(pageNumber);
      }
    }, { root, threshold: 0.35 });
    root.querySelectorAll('[data-pdf-page]').forEach((node) => observer.observe(node));
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      visiblePages.forEach((pageNumber) => {
        const requirement = pageRequirements[pageNumber] || { wordCount: 0, requiredSeconds: 15 };
        onVisiblePage(pageNumber, pages.length, requirement.wordCount, totalReadingSeconds);
      });
    }, 5000);
    const onVisibility = () => {
      if (!document.hidden) visiblePages.forEach((pageNumber) => {
        const requirement = pageRequirements[pageNumber] || { wordCount: 0, requiredSeconds: 15 };
        onVisiblePage(pageNumber, pages.length, requirement.wordCount, totalReadingSeconds);
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { observer.disconnect(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [pages, rendered, pageRequirements, totalReadingSeconds, onVisiblePage]);

  if (error) return <div className="space-y-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-6 text-center font-bold text-amber-900">
    <p>{errorMessage}</p>
    <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)} className="rounded-xl bg-amber-700 px-5 py-2 text-white hover:bg-amber-800">Try loading the PDF again</button>
  </div>;
  return <div ref={containerRef} className="max-h-[650px] space-y-5 overflow-y-auto rounded-xl border-2 border-slate-300 bg-slate-100 p-3">
    {!pages.length && <p className="p-8 text-center font-bold text-slate-600">Opening {title}...</p>}
    {pages.map((pageNumber) => <div key={pageNumber} data-pdf-page={pageNumber} className="mx-auto w-fit max-w-full rounded-lg bg-white p-2 shadow">
      <canvas aria-label={`${title}, page ${pageNumber}`} className="block h-auto max-w-full" />
      <div className="pt-2 text-center text-xs font-bold text-slate-500">Page {pageNumber}{readPages.includes(pageNumber) ? ' - read' : ''}</div>
    </div>)}
  </div>;
}
// ============================================
// ACTIVITY RESOURCE VIEWER
// ============================================
function ActivityResourceViewer({ resourceId }) {
  const [activityData, setActivityData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchActivityDetails(); }, [resourceId]);

  const fetchActivityDetails = async () => {
    try {
      const response = await axiosClient.get(`/child/learning/resources/activity/${resourceId}`);
      setActivityData(response.data);
    } catch (err) {
      console.error('Failed to load activity:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="text-center py-8"><div className="text-4xl animate-bounce">✏️</div></div>;

  const status = activityData?.progress?.status;
  const hasSubmission = status === 'graded' || status === 'pending' || status === 'submitted';

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-2xl p-8 border-2 border-green-200 min-h-[300px]">
        <div className="text-center space-y-4">
          <div className="text-6xl">✏️</div>
          <h3 className="text-2xl font-black text-gray-800">{activityData?.resource?.title}</h3>
          <p className="text-gray-700 font-bold text-lg">
            {activityData?.resource?.activity_type?.replace(/_/g, ' ').toUpperCase()}
          </p>
          <p className="text-gray-600 font-medium max-w-2xl mx-auto">
            {activityData?.resource?.instructions || 'Complete this activity to practice what you learned.'}
          </p>

          {hasSubmission ? (
            <div className="bg-white border-2 border-green-300 rounded-2xl p-6">
              <div className="text-4xl mb-2">✅</div>
              <p className="text-lg font-black text-green-700">Activity Submitted!</p>
              <p className="text-sm font-medium text-green-600">Your teacher will review your work</p>
            </div>
          ) : (
            <Link
              to={`/child/activities/${resourceId}`}
              className="inline-block px-8 py-4 bg-gradient-to-r from-green-500 to-emerald-600 text-white font-black text-lg rounded-full shadow-lg hover:shadow-xl transition transform hover:scale-105"
            >
              🎯 Start Activity
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================
// QUIZ RESOURCE VIEWER
// ============================================
function QuizResourceViewer({ resourceId }) {
  const [quizData, setQuizData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchQuizDetails(); }, [resourceId]);

  const fetchQuizDetails = async () => {
    try {
      const response = await axiosClient.get(`/child/learning/resources/quiz/${resourceId}`);
      setQuizData(response.data);
    } catch (err) {
      console.error('Failed to load quiz:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="text-center py-8"><div className="text-4xl animate-bounce">🧠</div></div>;

  const passing = quizData?.resource?.passing_score || 60;
  const scorePct = quizData?.progress?.percentage != null ? Number(quizData.progress.percentage) : null;
  const hasAttempt = scorePct != null;
  const isPassed = scorePct != null && scorePct >= passing;

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-br from-yellow-50 to-orange-50 rounded-2xl p-8 border-2 border-yellow-200 min-h-[300px]">
        <div className="text-center space-y-4">
          <div className="text-6xl">🧠</div>
          <h3 className="text-2xl font-black text-gray-800">{quizData?.resource?.title}</h3>
          <p className="text-gray-600 font-medium max-w-2xl mx-auto">
            {quizData?.resource?.description || 'Test your knowledge with this quiz!'}
          </p>
          <p className="text-sm font-bold text-orange-600">Passing score: {passing}%</p>

          {hasAttempt && isPassed ? (
            <div className="bg-white border-2 border-green-300 rounded-2xl p-6">
              <div className="text-4xl mb-2">🎉</div>
              <p className="text-lg font-black text-green-700">Quiz Passed!</p>
              <p className="text-sm font-medium text-green-600">Score: {Math.round(scorePct)}%</p>
            </div>
          ) : (
            <Link
              to={`/child/quizzes/${resourceId}`}
              className="inline-block px-8 py-4 bg-gradient-to-r from-yellow-500 to-orange-500 text-white font-black text-lg rounded-full shadow-lg hover:shadow-xl transition transform hover:scale-105"
            >
              {hasAttempt ? '🔄 Try Again' : '📝 Take Quiz'}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
