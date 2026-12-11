export function mapProfile(p: any) {
  if (!p) return null;
  return {
    id: p.id,
    user_id: p.userId,
    first_name: p.firstName,
    last_name: p.lastName,
    institutional_id: p.institutionalId ?? null,
    department: p.department ?? null,
    program_or_title: p.programOrTitle ?? null,
    contact_number: p.contactNumber ?? null,
    avatar_url: avatarForEmail(p.user?.email),
  };
}

export function avatarForEmail(email?: string | null): string | null {
  if (!email) return null;
  const e = email.toLowerCase();
  if (e === 'instructor@example.com') return '/avatars/instructor-ramon.jpg';
  if (e === 'maria@example.com') return '/avatars/instructor-maria.jpg';
  return null;
}

export function mapUser(u: any) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    is_active: u.isActive,
    verification_status: u.verificationStatus ?? 'VERIFIED',
    verification_proof_url: u.verificationProofUrl ?? null,
    verification_proof_name: u.verificationProofName ?? null,
    verification_notes: u.verificationNotes ?? null,
    verified_at: u.verifiedAt ?? null,
    created_at: u.createdAt,
    updated_at: u.updatedAt,
    profile: u.profile
      ? {
          id: u.profile.id,
          user_id: u.profile.userId,
          first_name: u.profile.firstName,
          last_name: u.profile.lastName,
          institutional_id: u.profile.institutionalId ?? null,
          department: u.profile.department ?? null,
          program_or_title: u.profile.programOrTitle ?? null,
          contact_number: u.profile.contactNumber ?? null,
          avatar_url: avatarForEmail(u.email),
        }
      : {
          id: 0,
          user_id: u.id,
          first_name: 'User',
          last_name: '',
          institutional_id: null,
          department: null,
          program_or_title: null,
          contact_number: null,
          avatar_url: avatarForEmail(u.email),
        },
  };
}

export function fullNameOf(u: any): string {
  if (!u?.profile) return u?.email || `User #${u?.id ?? ''}`;
  return `${u.profile.firstName} ${u.profile.lastName}`.trim();
}
