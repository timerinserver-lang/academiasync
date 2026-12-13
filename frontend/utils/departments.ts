export interface DepartmentOption {
  code: string
  name: string
  label: string
  programs: string[]
}

export const CSU_DEPARTMENTS: DepartmentOption[] = [
  {
    code: 'CAA',
    name: 'College of Agriculture and Agri-Industries',
    label: 'College of Agriculture and Agri-Industries (CAA)',
    programs: [
      'BSA - Major in Agronomy',
      'BSA - Major in Animal Science',
      'BSA - Major in Crop Protection',
      'BSA - Major in Horticulture',
      'BSA - Major in Soil Science',
      'BSFT - Bachelor of Science in Food Technology',
    ],
  },
  {
    code: 'CCIS',
    name: 'College of Computing and Information Sciences',
    label: 'College of Computing and Information Sciences (CCIS)',
    programs: [
      'BSCS - Bachelor of Science in Computer Science',
      'BSIS - Bachelor of Science in Information Systems',
      'BSIT - Bachelor of Science in Information Technology',
      'MSIT - Master of Science in Information Technology',
    ],
  },
  {
    code: 'CEd',
    name: 'College of Education',
    label: 'College of Education (CEd)',
    programs: [
      'BEEd - Bachelor of Elementary Education',
      'BSEd - Major in English',
      'BSEd - Major in Filipino',
      'BSEd - Major in Mathematics',
      'BSEd - Major in Science',
      'MAEd - Master of Arts in Education',
      'MS in Science Education',
      'MS in Mathematics Education',
      'PhD in Educational Administration',
      'PhD in Mathematics Education',
      'PhD in Science Education',
    ],
  },
  {
    code: 'CEGS',
    name: 'College of Engineering and Geo-Sciences',
    label: 'College of Engineering and Geo-Sciences (CEGS)',
    programs: [
      'BSABE - BS in Agricultural and Biosystems Engineering',
      'BSCE - BS in Civil Engineering',
      'BSECE - BS in Electronics Engineering',
      'BSGE - BS in Geodetic Engineering',
      'BSGeol - BS in Geology',
      'BSEM - BS in Mining Engineering',
    ],
  },
  {
    code: 'COFES',
    name: 'College of Forestry and Environmental Science',
    label: 'College of Forestry and Environmental Science (COFES)',
    programs: [
      'BSAF - BS in Agroforestry',
      'BSES - BS in Environmental Science',
      'BSF - BS in Forestry',
    ],
  },
  {
    code: 'CHaSS',
    name: 'College of Humanities and Social Sciences',
    label: 'College of Humanities and Social Sciences (CHaSS)',
    programs: [
      'AB Comm - Bachelor of Arts in Communication',
      'AB Socio - Bachelor of Arts in Sociology',
      'BS Psych - BS in Psychology',
      'BSSW - BS in Social Work',
    ],
  },
  {
    code: 'CMNS',
    name: 'College of Mathematics and Natural Sciences',
    label: 'College of Mathematics and Natural Sciences (CMNS)',
    programs: [
      'BSAM - BS in Applied Mathematics',
      'BS Bio - BS in Biology',
      'BS Chem - BS in Chemistry',
      'BS Physics - BS in Physics',
    ],
  },
]

export function getDepartmentByCode(code?: string | null): DepartmentOption | undefined {
  const q = String(code || '').trim().toLowerCase()
  if (!q) return undefined
  return CSU_DEPARTMENTS.find(
    (d) =>
      d.code.toLowerCase() === q ||
      d.name.toLowerCase() === q ||
      d.label.toLowerCase() === q
  )
}

export function getProgramsForDepartment(code?: string | null): string[] {
  return getDepartmentByCode(code)?.programs ?? []
}

export function getDepartmentDisplayName(code?: string | null): string {
  const dept = getDepartmentByCode(code)
  if (dept) return dept.label
  return String(code || '').trim()
}

export function composeInstructorProgramTitle(rank: string, program: string): string {
  const r = rank.trim()
  const p = program.trim()
  if (r && p) return `${r} · ${p}`
  return r || p
}

export function splitInstructorProgramTitle(
  value?: string | null,
  deptCode?: string | null
): { rank: string; program: string } {
  const raw = String(value || '').trim()
  if (!raw) return { rank: '', program: '' }

  const deptPrograms = getProgramsForDepartment(deptCode)
  const parts = raw
    .split('·')
    .map((s) => s.trim())
    .filter(Boolean)

  if (parts.length >= 2) {
    const maybeProg = parts.slice(1).join(' · ')
    return { rank: parts[0], program: maybeProg }
  }

  if (deptPrograms.some((p) => p.toLowerCase() === raw.toLowerCase())) {
    return { rank: '', program: raw }
  }

  return { rank: raw, program: '' }
}
