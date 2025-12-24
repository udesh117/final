import { supabase } from "../../lib/supabaseClient";
import { MAX_TEAM_SIZE, Role } from "../../constants";
import crypto from "crypto";
import { sendEmail } from "../../utils/email"; 

interface TeamMemberProfile {
    id: string;
    email: string;
    role: Role;
    is_verified?: boolean;
    Profiles: {
        first_name: string;
        last_name: string;
        avatar_url: string | null;
    } | null;
}

// 1. GET TEAM MEMBERS
//Retrieves all members of a specific team with their full profile details.
export const getTeamMembers = async (teamId: string): Promise<TeamMemberProfile[]> => {
    // 1) Get team member user_ids
    const { data: membershipRows, error: membersErr } = await supabase
        .from('TeamMembers')
        .select('user_id')
        .eq('team_id', teamId);

    if (membersErr) {
        console.error('Service Error [getTeamMembers]:', membersErr.message);
        throw new Error('Failed to fetch team members.');
    }

    const userIds = (membershipRows || []).map((r: any) => r.user_id).filter(Boolean);

    if (userIds.length === 0) return [];

    // 2) Fetch users (without embedded Profiles to avoid ambiguous relationships)
    const { data: usersData, error: usersErr } = await supabase
        .from('Users')
        .select('id, email, role, is_verified')
        .in('id', userIds as string[]);

    if (usersErr) {
        console.error('Service Error [getTeamMembers - users]:', usersErr.message);
        throw new Error('Failed to fetch user records for team members.');
    }

    // 3) Fetch profiles separately and map by user_id
    const { data: profilesData, error: profilesErr } = await supabase
        .from('Profiles')
        .select('user_id, first_name, last_name, avatar_url')
        .in('user_id', userIds as string[]);

    if (profilesErr) {
        console.error('Service Error [getTeamMembers - profiles]:', profilesErr.message);
        throw new Error('Failed to fetch profile records for team members.');
    }

    const profilesByUser: Record<string, any> = {};
    (profilesData || []).forEach((p: any) => {
        profilesByUser[String(p.user_id)] = p;
    });

    // 4) Merge users and profiles into the expected TeamMemberProfile shape
    const result: TeamMemberProfile[] = (usersData || []).map((u: any) => ({
        id: u.id,
        email: u.email,
        role: u.role,
        is_verified: u.is_verified,
        Profiles: profilesByUser[String(u.id)] || null,
    }));

    return result;
};


// 2. REMOVE TEAM MEMBER

// Removes a member from a team by deleting their TeamMembers entry.
export const removeTeamMember = async (teamId: string, memberId: string): Promise<void> => {
    // A. Security Check: Ensure the member is actually linked to this team
    const { data: membership, error: checkError } = await supabase
        .from("TeamMembers")
        .select("team_id")
        .eq("team_id", teamId)
        .eq("user_id", memberId)
        .maybeSingle();

    if (checkError) throw checkError;
    if (!membership) {
        throw new Error("Member not found in the specified team.");
    }

    // B. Delete the membership link
    const { error: deleteError } = await supabase
        .from("TeamMembers")
        .delete()
        .eq("team_id", teamId)
        .eq("user_id", memberId);

    if (deleteError) {
        console.error("Service Error [removeTeamMember]:", deleteError.message);
        throw new Error("Failed to remove member from team.");
    }
};

// 3. INVITE TEAM MEMBER
//Creates an invite token and sends an email. Reuses logic from team.controller.
export const inviteTeamMember = async (teamId: string, teamName: string, email: string, currentMemberCount: number): Promise<void> => {
    if (currentMemberCount >= MAX_TEAM_SIZE) {
        throw new Error("Team is already full (Max 4 members).");
    }

    // A. Create Invitation Token
    const inviteToken = crypto.randomBytes(16).toString("hex");
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

    const { error: inviteError } = await supabase
      .from("TeamInvitations")
      .insert([{
        team_id: teamId,
        email: email,
        token: inviteToken,
        expires_at: expiresAt.toISOString(),
        status: 'pending'
      }]);

    if (inviteError) {
        if (inviteError.code === '23505') throw new Error("User already has a pending invite for this team.");
        throw inviteError;
    }

    // B. Send Invite Email
    const inviteLink = `${process.env.FRONTEND_URL}/join-team?token=${inviteToken}`;

    await sendEmail({
      to: email,
      subject: `Invitation to join ${teamName} on HackOnX`,
      html: `<p>You have been invited to join the team <strong>${teamName}</strong>.</p>
             <p>Click the link below to accept:</p>
             <a href="${inviteLink}">${inviteLink}</a>
             <p>This link expires in 48 hours.</p>`,
    });
};

// 4. UPDATE TEAM DETAILS (PATCH)
interface TeamUpdateData {
    name?: string;
    project_category?: string;
    description?: string | null;
}

export const updateTeamDetails = async (teamId: string, updates: TeamUpdateData): Promise<any> => {
    // Only update allowed fields
    const validUpdates: any = {
        name: updates.name,
        description: updates.description,
        // project_category: updates.project_category, // Uncomment when column is added
    };
    
    // Remove undefined properties to prevent errors during update
    Object.keys(validUpdates).forEach((key) => {
        const typedKey = key as keyof typeof validUpdates;
        if (validUpdates[typedKey] === undefined) {
            delete validUpdates[typedKey];
        }
    });

    if (Object.keys(validUpdates).length === 0) {
        throw new Error("No valid fields provided for update.");
    }

    const { data: updatedTeam, error } = await supabase
        .from("Teams")
        .update(validUpdates)
        .eq("id", teamId)
        .select()
        .single();

    if (error) {
        console.error("Service Error [updateTeamDetails]:", error.message);
        throw new Error("Failed to update team details.");
    }
    
    return updatedTeam;
};