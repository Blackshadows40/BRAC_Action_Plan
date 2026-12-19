Applied to project vgkneqhnaazoesmsmdxm as migration `cadenceflow_domain_model`:
profiles (+email, designation, work_area, phone, brac_pin, avatar_url, notes, updated_at; trigger copies sign-up metadata),
tasks (+component, vdo, member_id, notes; status adds 'blocked'),
new: vdo_members, component_activities, activity_members, topics (all RLS: user_id = auth.uid()).
Applied: `workspace_vdos_documents` (vdos, activity_documents, profiles.role) and `member_fields_and_attendance`
(vdo_members + nid, dob, guardian_name/nid/phone, pra_number, household_number, wealth_category, member_type; attendance table; new dedupe index).
Applied: `activity_half_day` (component_activities.half: first | second | full).
Applied: `member_flexible_nid_identity` (vdo_members.vdo nullable; unique (user_id, nid) replaces the old dedupe index).
