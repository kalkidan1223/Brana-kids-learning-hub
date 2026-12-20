const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const YOUTUBE_ENDPOINT = 'https://www.googleapis.com/youtube/v3';

function cleanList(value, maxItems = 5) {
  if (!Array.isArray(value)) return [];
  return value.map(item => String(item || '').trim().slice(0, 300)).filter(Boolean).slice(0, maxItems);
}

async function verifiedYouTubeVideos(queryText) {
  const apiKey = process.env.YOUTUBE_DATA_API_KEY;
  if (!apiKey || !queryText) return [];
  try {
    const searchUrl = new URL(`${YOUTUBE_ENDPOINT}/search`);
    Object.entries({ key: apiKey, part: 'snippet', q: queryText, type: 'video',
      videoEmbeddable: 'true', safeSearch: 'strict', maxResults: '5' }).forEach(([key, value]) => searchUrl.searchParams.set(key, value));
    const search = await fetch(searchUrl, { signal: AbortSignal.timeout(5000) });
    if (!search.ok) return [];
    const items = (await search.json()).items || [];
    const ids = items.map(item => item.id?.videoId).filter(Boolean);
    if (!ids.length) return [];

    const detailsUrl = new URL(`${YOUTUBE_ENDPOINT}/videos`);
    Object.entries({ key: apiKey, part: 'snippet,status', id: ids.join(',') }).forEach(([key, value]) => detailsUrl.searchParams.set(key, value));
    const details = await fetch(detailsUrl, { signal: AbortSignal.timeout(5000) });
    if (!details.ok) return [];
    return ((await details.json()).items || [])
      .filter(video => video.status?.privacyStatus === 'public' && video.status?.embeddable === true)
      .map(video => ({
        video_id: video.id,
        title: String(video.snippet?.title || '').slice(0, 200),
        channel: String(video.snippet?.channelTitle || '').slice(0, 120),
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`,
        verified_public: true,
        verified_embeddable: true,
      })).slice(0, 5);
  } catch (error) {
    console.warn(`YouTube resource lookup unavailable: ${error.message}`);
    return [];
  }
}

async function suggestSupplementaryContent({ grade, subject, topic }) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const model = process.env.GEMINI_MODEL;
  const fallback = { provider: 'gemini', available: false, remedial_lesson_outline: [],
    practice_activity_ideas: [], verified_videos: [], resource_search_terms: [] };
  if (!apiKey || !model) return { ...fallback, unavailable_reason: 'Gemini is not configured.' };

  try {
    const endpoint = `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `Suggest safe, age-appropriate supplemental learning for grade ${grade}, subject ${subject}, exact topic ${topic}. Return JSON only with keys title (string), remedial_lesson_outline (array of short steps), practice_activity_ideas (array), resource_search_terms (array). Do not provide URLs, YouTube titles, student data, or scores. This is a teacher draft, not an assessment or published lesson.` }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!response.ok) throw new Error(`Gemini returned ${response.status}`);
    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    const suggestion = JSON.parse(text);
    const videos = await verifiedYouTubeVideos(`${grade} ${subject} ${topic} educational children beginner`);
    return {
      provider: 'gemini', available: true,
      title: String(suggestion.title || `Extra practice: ${topic}`).slice(0, 160),
      remedial_lesson_outline: cleanList(suggestion.remedial_lesson_outline, 8),
      practice_activity_ideas: cleanList(suggestion.practice_activity_ideas, 8),
      resource_search_terms: cleanList(suggestion.resource_search_terms, 5),
      verified_videos: videos,
      youtube_lookup_available: Boolean(process.env.YOUTUBE_DATA_API_KEY),
    };
  } catch (error) {
    console.warn(`Gemini supplementary suggestion unavailable: ${error.message}`);
    return { ...fallback, unavailable_reason: 'Supplementary content suggestions are temporarily unavailable.' };
  }
}

module.exports = { suggestSupplementaryContent };
