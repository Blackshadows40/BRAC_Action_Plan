Applied to project vgkneqhnaazoesmsmdxm as migration `cadenceflow_domain_model`:
profiles (+email, designation, work_area, phone, brac_pin, avatar_url, notes, updated_at; trigger copies sign-up metadata),
tasks (+component, vdo, member_id, notes; status adds 'blocked'),
new: vdo_members, component_activities, activity_members, topics (all RLS: user_id = auth.uid()).
