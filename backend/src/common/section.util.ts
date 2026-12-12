export function nextAvailableSectionName(existingNames: Iterable<string>): string {
  const used = new Set(Array.from(existingNames, (name) => name.trim().toLowerCase()));
  for (let i = 0; i < 26; i++) {
    const candidate = `Section ${String.fromCharCode(65 + i)}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  let n = 27;
  while (used.has(`section ${n}`)) n++;
  return `Section ${n}`;
}

export async function generateUniqueSectionJoinCode(prisma: any): Promise<string> {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 15; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const [secDup, courseDup] = await Promise.all([
      prisma.courseInstructor.findFirst({ where: { joinCode: code }, select: { id: true } }),
      prisma.course.findFirst({ where: { joinCode: code }, select: { id: true } }),
    ]);
    if (!secDup && !courseDup) return code;
  }
  return `SEC${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

export function enrollmentMatchesInstructorSection(
  enrollment: { sectionId?: number | null; facultyInChargeId?: number | null; section?: { instructorId?: number | null } | null },
  instructorId: number,
  sectionId?: number | null,
): boolean {
  if (sectionId !== undefined && sectionId !== null) {
    if (enrollment.sectionId !== undefined && enrollment.sectionId !== null) {
      return enrollment.sectionId === sectionId;
    }
    return enrollment.facultyInChargeId === instructorId;
  }
  if (enrollment.section?.instructorId !== undefined && enrollment.section?.instructorId !== null) {
    return enrollment.section.instructorId === instructorId;
  }
  return enrollment.facultyInChargeId === instructorId;
}

export function resolveInstructorSectionFromList<T extends { id: number; instructorId: number; isPrimary?: boolean }>(
  sections: T[],
  instructorId: number,
  requestedSectionId?: number | null,
): T | null {
  if (requestedSectionId) {
    return sections.find((s) => s.id === requestedSectionId && s.instructorId === instructorId) || null;
  }
  const owned = sections
    .filter((s) => s.instructorId === instructorId)
    .sort((a, b) => (Boolean(a.isPrimary) === Boolean(b.isPrimary) ? a.id - b.id : a.isPrimary ? -1 : 1));
  return owned[0] || null;
}
