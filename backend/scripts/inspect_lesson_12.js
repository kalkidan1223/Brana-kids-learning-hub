require('dotenv').config();
const { query } = require('../src/config/db');

async function main() {
  const lesson = await query('SELECT * FROM lessons WHERE id = 12');
  console.log('--- LESSON 12 ---');
  console.log(lesson.rows[0]);

  const activities = await query('SELECT id, lesson_id, title, activity_type, activity_config, instructions, status FROM activities WHERE lesson_id = 12');
  console.log('--- ACTIVITIES IN LESSON 12 ---');
  console.log(JSON.stringify(activities.rows, null, 2));

  const resources = await query('SELECT id, lesson_id, resource_type, resource_id, title, display_order FROM lesson_resources WHERE lesson_id = 12 ORDER BY display_order');
  console.log('--- LESSON_RESOURCES IN LESSON 12 ---');
  console.log(JSON.stringify(resources.rows, null, 2));

  const allActivities = await query('SELECT id, lesson_id, title, activity_type, created_at FROM activities ORDER BY id DESC LIMIT 5');
  console.log('--- LATEST 5 ACTIVITIES OVERALL ---');
  console.log(JSON.stringify(allActivities.rows, null, 2));

  const allVideos = await query('SELECT id, lesson_id, title, video_url, duration_seconds, completion_threshold FROM videos WHERE lesson_id = 12');
  console.log('--- VIDEOS IN LESSON 12 ---');
  console.log(JSON.stringify(allVideos.rows, null, 2));

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
