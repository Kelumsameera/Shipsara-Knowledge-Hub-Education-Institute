import Image from 'next/image';

interface ImageCourse { slug: string; coverKey?: string | null; thumbnailKey?: string | null }
/** Finished artwork that ships with the site. Any other course shows its uploaded picture or the classroom photo. */
const BUNDLED = new Set(['basic-spoken-english', 'computer-basics', 'little-coder', 'ms-office-multimedia', 'school-ict']);
const uploaded = (key?: string | null) => !!key?.startsWith('course-images/');

export function courseImageSrc(c: ImageCourse, kind: 'cover' | 'thumbnail' = 'thumbnail') {
  const order = kind === 'cover' ? (['cover', 'thumbnail'] as const) : (['thumbnail', 'cover'] as const);
  for (const k of order) { const key = k === 'cover' ? c.coverKey : c.thumbnailKey; if (uploaded(key)) return `/api/v1/public/courses/${c.slug}/image/${k}?k=${encodeURIComponent(key!)}`; }
  return BUNDLED.has(c.slug) ? `/course-banners/${c.slug}.webp` : '/brand/classroom-learning.webp';
}

/** The course name follows as text, so the picture is decorative. */
export function CourseImage({ course, kind, sizes, priority }: { course: ImageCourse; kind?: 'cover' | 'thumbnail'; sizes: string; priority?: boolean }) {
  const src = courseImageSrc(course, kind);
  return (
    <div className="course-image">
      {src.startsWith('/api/') ? <img src={src} alt="" loading={priority ? 'eager' : 'lazy'} /> : <Image src={src} alt="" fill sizes={sizes} priority={priority} />}
    </div>
  );
}
