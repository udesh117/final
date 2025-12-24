import { supabase } from "../../lib/supabaseClient";

interface SubmissionData {
    teamId: string;
    title: string;
    description?: string;
    repoUrl?: string;
    zipStoragePath?: string;
}

// 1. CREATE SUBMISSION (Initial Draft)

// Creates the initial submission record for a team, setting the status to 'draft'.
export const createSubmission = async (data: SubmissionData, hackathonId: string): Promise<any> => {
    // 1. Check if a submission already exists (optional, but prevents clutter)
    const { data: existingSubmission } = await supabase
        .from("Submissions")
        .select("id")
        .eq("team_id", data.teamId)
        .eq("hackathon_id", hackathonId)
        .eq("status", "draft")
        .maybeSingle();

    if (existingSubmission) {
        // If a draft exists, update it instead of creating a new one
        const { data: updatedSubmission, error: updateError } = await supabase
            .from("Submissions")
            .update({
                title: data.title,
                description: data.description,
                repo_url: data.repoUrl,
                zip_storage_path: data.zipStoragePath,
                created_at: new Date().toISOString() // update timestamp
            })
            .eq("id", existingSubmission.id)
            .eq("hackathon_id", hackathonId)
            .select()
            .single();
        
        if (updateError) throw updateError;
        return updatedSubmission;
    }

    // 2. Insert new submission record
    const { data: newSubmission, error: insertError } = await supabase
        .from("Submissions")
        .insert({
            team_id: data.teamId,
            hackathon_id: hackathonId,
            title: data.title,
            description: data.description,
            repo_url: data.repoUrl,
            zip_storage_path: data.zipStoragePath,
            status: 'draft'
        })
        .select()
        .single();

    if (insertError) throw insertError;
    return newSubmission;
};


// 2. GET SUBMISSION BY ID
// Retrieves a submission by its ID. Used by participants (to view) and judges/admins.

export const getSubmissionById = async (submissionId: string, hackathonId?: string): Promise<any> => {
    let query: any = supabase
        .from("Submissions")
        .select(`
            *,
            team:Teams (
                id, name, leader_id,
                members:TeamMembers (
                    user:Users (
                        id, email, role, is_verified
                    )
                )
            )
        `)
        .eq("id", submissionId);

    if (hackathonId) {
        query = query.eq("hackathon_id", hackathonId);
    }

    let { data: submission, error } = await query.maybeSingle();

    if (error) {
        console.error("Service Error [getSubmissionById]:", error.message);
        throw new Error("Failed to retrieve submission details.");
    }

    // Attach profiles for team members if present
    try {
        const members = submission?.team?.members || [];
        const userIds: string[] = [];
        members.forEach((m: any) => {
            const u = m.user || m;
            if (u && u.id) userIds.push(u.id);
        });

        if (userIds.length > 0) {
            const { data: profilesData, error: profilesErr } = await supabase
                .from('Profiles')
                .select('user_id, first_name, last_name')
                .in('user_id', userIds as string[]);
            const profilesByUser: Record<string, any> = {};
            if (!profilesErr && profilesData) {
                profilesData.forEach((p: any) => { profilesByUser[String(p.user_id)] = p; });
            }

            submission.team.members = members.map((m: any) => {
                const u = m.user || m;
                const profile = u && u.id ? (profilesByUser[String(u.id)] || null) : null;
                return { user: { ...u, profile } };
            });
        }
    } catch (e) {
        // Non-fatal: if profiles fetch fails, just return submission without profiles
        console.error('Warning: could not attach member profiles for submission:', (e as any).message || e);
    }

    return submission;
};


// 3. UPDATE SUBMISSION DETAILS (PATCH)

// Allows updating title, description, or links on a submission.

interface SubmissionUpdateData {
    title?: string;
    description?: string;
    repoUrl?: string;
    zipStoragePath?: string;
}

export const updateSubmissionDetails = async (submissionId: string, teamId: string, updates: SubmissionUpdateData, hackathonId: string): Promise<any> => {
    // Prevent updating 'submitted_at' or 'status' via this general endpoint
    const validUpdates = {
        title: updates.title,
        description: updates.description,
        repo_url: updates.repoUrl,
        zip_storage_path: updates.zipStoragePath,
    };
    
    const { data: updatedSubmission, error } = await supabase
        .from("Submissions")
        .update(validUpdates)
        .eq("id", submissionId)
        .eq("team_id", teamId) // Ensure ownership
        .eq("hackathon_id", hackathonId)
        .select()
        .single();

    if (error) {
        console.error("Service Error [updateSubmissionDetails]:", error.message);
        throw new Error("Failed to update submission details.");
    }
    
    return updatedSubmission;
};