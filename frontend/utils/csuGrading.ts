export interface CsuGradeEquivalent {
  numerical: string
  letter: string
  range: string
  description: string
}

export type CsuDispositionCode =
  | 'PASS'
  | 'INTERVENTION_KEEP_AVG'
  | 'INTERVENTION_MAX_3_0'
  | 'FAILED_5_0'
  | 'NO_DATA'

export interface CsuGradingSummary {
  weighted_average_pct: number | null
  disposition: CsuDispositionCode
  disposition_label: string
  disposition_detail: string
  numerical_grade: string | null
  letter_grade: string | null
  descriptive_rating: string | null
  max_grade_after_intervention: string | null
  attained_ratio_pct: number
}

export interface CsuSpecialGrade {
  code: string
  description: string
}

export const CSU_GRADING_SCALE: CsuGradeEquivalent[] = [
  { numerical: '1.00', letter: 'A', range: '97 – 100%', description: 'Exceeds expected learning outcomes with mastery' },
  { numerical: '1.25', letter: 'A-', range: '93 – 96%', description: 'Exceeds expected learning outcomes with mastery' },
  { numerical: '1.50', letter: 'B+', range: '89 – 92%', description: 'Meets expected learning outcomes with good comprehension of the course, good command of the skills needed, and with full engagement with the course requirements and activities.' },
  { numerical: '1.75', letter: 'B', range: '85 – 88%', description: 'Meets expected learning outcomes with good comprehension of the course, good command of the skills needed, and with full engagement with the course requirements and activities.' },
  { numerical: '2.00', letter: 'B-', range: '80 – 84%', description: 'Meets expected learning outcomes with good comprehension of the course, good command of the skills needed, and with full engagement with the course requirements and activities.' },
  { numerical: '2.25', letter: 'C+', range: '75 – 79%', description: 'Has adequate and satisfactory comprehension of the course and the skills needed and has met the basic requirements for completing assigned work and class activities.' },
  { numerical: '2.50', letter: 'C', range: '70 – 74%', description: 'Has adequate and satisfactory comprehension of the course and the skills needed and has met the basic requirements for completing assigned work and class activities.' },
  { numerical: '2.75', letter: 'C-', range: '65 – 69%', description: 'Has adequate and satisfactory comprehension of the course and the skills needed and has met the basic requirements for completing assigned work and class activities.' },
  { numerical: '3.00', letter: 'D', range: '60 – 64%', description: 'Meets minimum expectation, needs improvement' },
  { numerical: '5.00', letter: 'E', range: 'Below 60%', description: 'Does not meet expected learning outcomes' },
]

export const CSU_SPECIAL_GRADES: CsuSpecialGrade[] = [
  { code: 'INC', description: 'Pass but with lacking requirements' },
  { code: 'DRP', description: 'Dropped – did not attend the class and without approval' },
  { code: 'W', description: 'Withdrawn – did not attend the class with proper approval' },
]

export function getCsuGradeEquivalent(pct: number): CsuGradeEquivalent {
  if (pct < 60) return CSU_GRADING_SCALE[9]
  const rounded = Math.min(100, Math.round(pct))
  if (rounded >= 97) return CSU_GRADING_SCALE[0]
  if (rounded >= 93) return CSU_GRADING_SCALE[1]
  if (rounded >= 89) return CSU_GRADING_SCALE[2]
  if (rounded >= 85) return CSU_GRADING_SCALE[3]
  if (rounded >= 80) return CSU_GRADING_SCALE[4]
  if (rounded >= 75) return CSU_GRADING_SCALE[5]
  if (rounded >= 70) return CSU_GRADING_SCALE[6]
  if (rounded >= 65) return CSU_GRADING_SCALE[7]
  return CSU_GRADING_SCALE[8]
}

/**
 * Default CSU IT 108 syllabus CO weights when a course has 3 COs:
 * CO1 = 31.25% (C), CO2 = 43.75% (C/P), CO3 = 25.00% (C/A/P) -> 100.00%.
 * For any other CO count, splits 100% equally across all COs.
 */
export function getDefaultCoWeight(index: number, total: number): number {
  if (total === 3) {
    return [31.25, 43.75, 25.0][index] ?? 33.33
  }
  if (total <= 0) return 0
  return Number((100 / total).toFixed(2))
}

export function getDefaultCoDomain(index: number): string {
  return ['C', 'C/P', 'C/A/P'][index] || 'C/P'
}

export function computeWeightedCoScore(
  assignments: {
    raw_score: number | null
    max_score: number
    weight_percentage: number
    submission_status: string
  }[]
): number | null {
  const graded = assignments.filter(
    (a) => a.submission_status === 'GRADED' && a.raw_score !== null && a.max_score > 0
  )
  if (graded.length === 0) return null

  const weightSum = graded.reduce((sum, a) => sum + (Number(a.weight_percentage) || 0), 0)
  if (weightSum > 0) {
    const weightedPct = graded.reduce((sum, a) => {
      const pct = ((a.raw_score ?? 0) / a.max_score) * 100
      return sum + pct * ((Number(a.weight_percentage) || 0) / weightSum)
    }, 0)
    return Number(weightedPct.toFixed(2))
  }

  const earned = graded.reduce((sum, a) => sum + (a.raw_score ?? 0), 0)
  const possible = graded.reduce((sum, a) => sum + a.max_score, 0)
  return possible > 0 ? Number(((earned / possible) * 100).toFixed(2)) : null
}

export function computeCsuGradingSummary(
  outcomes: {
    co_score_pct: number | null
    attained: boolean
    co_weight_pct?: number
    intervention_passed?: boolean
  }[]
): CsuGradingSummary {
  const scored = outcomes.filter((o) => o.co_score_pct !== null)
  if (scored.length === 0) {
    return {
      weighted_average_pct: null,
      disposition: 'NO_DATA',
      disposition_label: 'Awaiting Graded Submissions',
      disposition_detail:
        'No graded coursework recorded yet. CSU OBE disposition and numerical equivalent will compute automatically once COs are graded.',
      numerical_grade: null,
      letter_grade: null,
      descriptive_rating: null,
      max_grade_after_intervention: null,
      attained_ratio_pct: 0,
    }
  }

  const totalWeight = scored.reduce((sum, o) => sum + (o.co_weight_pct || 0), 0)
  const weightedAvg =
    totalWeight > 0
      ? Number(
          (
            scored.reduce(
              (sum, o) => sum + (o.co_score_pct || 0) * ((o.co_weight_pct || 0) / totalWeight),
              0
            )
          ).toFixed(2)
        )
      : Number(
          (scored.reduce((sum, o) => sum + (o.co_score_pct || 0), 0) / scored.length).toFixed(2)
        )

  const rawAttainedCount = scored.filter((o) => o.attained).length
  const effectiveAttainedCount = scored.filter((o) => o.attained || Boolean(o.intervention_passed)).length
  const effectiveUnattainedCount = scored.length - effectiveAttainedCount
  const hadIntervention = scored.some((o) => !o.attained && Boolean(o.intervention_passed))
  const attainedRatioPct = Number(((effectiveAttainedCount / scored.length) * 100).toFixed(1))
  const eq = getCsuGradeEquivalent(weightedAvg)

  // CSU Grading Rule 1: All COs >= target (or remediated via intervention) and avg >= 60%
  if (effectiveUnattainedCount === 0 && weightedAvg >= 60) {
    return {
      weighted_average_pct: weightedAvg,
      disposition: 'PASS',
      disposition_label: hadIntervention ? 'Pass (After Intervention)' : 'Pass',
      disposition_detail: hadIntervention
        ? 'All Course Outcomes attained (including passed intervention/removal exam). Final grade retains original weighted average.'
        : 'All evaluated Course Outcomes attained their target threshold (≥ 60%). Final grade follows the CSU Numerical Grade Equivalent table.',
      numerical_grade: eq.numerical,
      letter_grade: eq.letter,
      descriptive_rating: hadIntervention ? `${eq.description} (Passed via Intervention)` : eq.description,
      max_grade_after_intervention: null,
      attained_ratio_pct: attainedRatioPct,
    }
  }

  // CSU Grading Rule 2: Average >= 60%, but at least 1 CO < target
  if (weightedAvg >= 60 && effectiveUnattainedCount >= 1) {
    return {
      weighted_average_pct: weightedAvg,
      disposition: 'INTERVENTION_KEEP_AVG',
      disposition_label: 'Intervention / Removal Exam',
      disposition_detail:
        'Weighted CO average is ≥ 60%, but at least 1 CO is below target. Student must undergo intervention/removal exam; upon passing, final grade remains based on the original average.',
      numerical_grade: eq.numerical,
      letter_grade: eq.letter,
      descriptive_rating: `${eq.description} (Pending Intervention)`,
      max_grade_after_intervention: eq.numerical,
      attained_ratio_pct: attainedRatioPct,
    }
  }

  // CSU Grading Rule 3: Average < 60%, but >= 50% of COs attained originally
  if (weightedAvg < 60 && rawAttainedCount / scored.length >= 0.5) {
    if (effectiveUnattainedCount === 0) {
      return {
        weighted_average_pct: weightedAvg,
        disposition: 'PASS',
        disposition_label: 'Pass (After Intervention — Capped 3.00)',
        disposition_detail:
          'Weighted CO average was < 60%, but all remaining COs passed intervention/removal exam. Highest possible grade is capped at 3.00 (D).',
        numerical_grade: '3.00',
        letter_grade: 'D',
        descriptive_rating: 'Meets minimum expectation (Passed via Intervention, Max 3.00)',
        max_grade_after_intervention: '3.00',
        attained_ratio_pct: attainedRatioPct,
      }
    }
    return {
      weighted_average_pct: weightedAvg,
      disposition: 'INTERVENTION_MAX_3_0',
      disposition_label: 'Intervention (Max 3.00)',
      disposition_detail:
        'Weighted CO average is < 60%, but at least 50% of COs were attained. Student may undergo intervention/removal exam; highest possible grade after passing is 3.00 (D).',
      numerical_grade: '3.00*',
      letter_grade: 'D*',
      descriptive_rating: 'Conditional — Max 3.00 after Intervention',
      max_grade_after_intervention: '3.00',
      attained_ratio_pct: attainedRatioPct,
    }
  }

  // CSU Grading Rule 4: Average < 60% AND > 50% of COs did NOT attain target
  return {
    weighted_average_pct: weightedAvg,
    disposition: 'FAILED_5_0',
    disposition_label: 'Failed (5.00)',
    disposition_detail:
      'Weighted CO average is < 60% and more than 50% of Course Outcomes did not attain the target threshold. Final course disposition is Failed (5.00).',
    numerical_grade: '5.00',
    letter_grade: 'E',
    descriptive_rating: 'Failed',
    max_grade_after_intervention: null,
    attained_ratio_pct: attainedRatioPct,
  }
}

export function suggestFinalGradeNumber(summary?: CsuGradingSummary | null): string {
  if (!summary || !summary.numerical_grade) return ''
  return summary.numerical_grade.replace('*', '')
}
