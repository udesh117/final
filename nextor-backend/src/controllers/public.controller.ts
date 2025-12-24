import { Request, Response } from "express";
import { getInternalLeaderboard } from "../services/admin/admin.service"; // Reuse service function
import {supabase} from "../lib/supabaseClient";

// ------------------------------------------------------------------
// GET /api/public/leaderboard (Public, Unauthenticated Endpoint)
// ------------------------------------------------------------------

export const getPublicLeaderboardController = async (req: Request, res: Response): Promise<any> => {
    try {
        // --- PUBLIC ENDPOINT HARDENING ---
        // 1. Set defaults for public use (prevents DOS via large requests)
        const page = parseInt(req.query.page as string) || 1;
        const limit = parseInt(req.query.limit as string) || 50; // Max 50 per page for public
        
        // 2. Allow limited public filters (e.g., by category, not team name)
        const filters = {
            category: req.query.category as string,
            // DO NOT expose teamName filtering for public view unless necessary
        };
        
        // 3. CRITICAL: Pass true for isPublishedFilter
        const result = await getInternalLeaderboard(page, limit, filters, true); 

        // Return a consistent object shape with leaderboard array
        return res.status(200).json({
          message: 'Public leaderboard retrieved successfully.',
          leaderboard: result
        });

    } catch (error: any) {
        console.error("Controller Error [getPublicLeaderboardController]:", error.message);
        return res.status(500).json({ message: "Server Error", details: error.message });
    }
};


// 1. Get List of Active Hackathons
export const getActiveHackathonsController = async (req: Request, res: Response) => {
  try {
    // We only want events that are currently 'active' and whose submission deadline has NOT passed.
    const { data, error } = await supabase
      .from('Hackathons')
      .select('id, name, slug, max_team_size, submission_deadline, status')
      .eq('status', 'active')
      .gte('submission_deadline', new Date().toISOString()) // Only future deadlines
      .order('submission_deadline', { ascending: true });

    if (error) throw error;

    return res.status(200).json({
      message: "Active hackathons retrieved successfully.",
      hackathons: data
    });

  } catch (error: any) {
    console.error("Get Active Hackathons Error:", error.message);
    return res.status(500).json({ message: "Failed to retrieve hackathons" });
  }
};

// 2. Get All Hackathons with optional status filtering
export const getAllHackathonsController = async (req: Request, res: Response) => {
  try {
    const statusFilter = (req.query.status as string) || 'All';

    // The DB schema stores flexible event details inside `event_info_json`.
    // Select only stable top-level columns and the JSON blob, then
    // map/flatten fields in application code to avoid mismatches.
    const { data, error } = await supabase
      .from('Hackathons')
      .select(`
        id,
        name,
        slug,
        status,
        submission_deadline,
        max_team_size,
        event_info_json,
        banner,
        cities,
        modes,
        themes,
        created_at,
        updated_at
      `)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const raw = data || [];

    // Normalize and flatten fields from event_info_json for the frontend
    const normalized = raw.map((h: any) => {
      const info = h.event_info_json || {};

      const start_date = info.start_date || null;
      const end_date = info.end_date || null;
      const registration_deadline = info.registration_deadline || null;

      return {
        id: h.id,
        name: h.name,
        slug: h.slug,
        status: h.status,
        submission_deadline: h.submission_deadline,
        max_team_size: h.max_team_size,
        created_at: h.created_at,
        updated_at: h.updated_at,
        // Flattened from JSONB
        start_date,
        end_date,
        registration_deadline,
        organizer_name: info.organizer_name || info.organizer || null,
        organizer_logo: info.organizer_logo || info.organizer_logo_url || null,
        organizer_handle: info.organizer_handle || info.organizer_twitter || null,
        organizer_profile_slug: info.organizer_profile_slug || info.organizer_slug || null,
        location: info.location || info.city || (Array.isArray(h.cities) && h.cities.length > 0 ? h.cities[0] : null),
        venue: info.venue || null,
        timezone: info.timezone || null,
        mode: info.mode || (Array.isArray(h.modes) && h.modes.length > 0 ? h.modes[0] : (h.mode || null)),
        description: info.description || null,
        theme: info.theme || info.themes || h.themes || [],
        prizes: info.prizes || null,
        requirements: info.requirements || null,
        // UI / presentation helpers (fallback to top-level banner column)
        banner_url: info.banner_url || h.banner || info.hero_image || null,
        banner_gradient: info.banner_gradient || null,
        discord_url: info.discord_url || info.discord || null,
        registration_url: info.registration_url || info.registration_link || null,
        is_registration_open: (typeof info.is_registration_open === 'boolean') ? info.is_registration_open : null,
        // counts / stats (may be populated by background jobs or admin panel)
        registrations_count: (info.registrations_count !== undefined) ? info.registrations_count : null,
        teams_count: (info.teams_count !== undefined) ? info.teams_count : null,
        acceptance_rate: (info.acceptance_rate !== undefined) ? info.acceptance_rate : null,
        social_links: info.social_links || info.social || null,
        schedule: info.schedule || null,
        rules: info.rules || info.rules_text || null,
        // expose arrays as-is for frontend selects
        cities: h.cities || (info.cities || []),
        modes: h.modes || (info.modes || []),
        themes: h.themes || (info.themes || info.theme || []),
        raw_event_info: info
      };
    });

    // Apply status filter in application code (safer given flexible schema)
    const now = new Date();
    const cityFilter = (req.query.city as string) || null;
    const modeFilter = (req.query.mode as string) || null;
    const themeFilter = (req.query.theme as string) || null;

    const sf = String(statusFilter).toLowerCase();

    const filtered = (sf && sf !== 'all')
      ? normalized.filter((h: any) => {
          const s = h.start_date ? new Date(h.start_date) : null;
          const e = h.end_date ? new Date(h.end_date) : null;
          const r = h.registration_deadline ? new Date(h.registration_deadline) : null;
          const dbStatus = h.status ? String(h.status).toLowerCase() : '';

          if (sf === 'live') {
            // Consider an event live if event dates span now OR DB status is explicitly 'live'
            const byDates = s && e && s <= now && e >= now;
            const byDb = dbStatus === 'live';
            return byDates || byDb;
          }
          if (sf === 'upcoming') {
            // Upcoming if start_date exists and is in the future OR DB status says 'upcoming'
            const byDates = s && s > now;
            const byDb = dbStatus === 'upcoming';
            return byDates || byDb;
          }
          if (sf === 'registration open' || sf === 'registration_open' || sf === 'registration-open') {
            const byDates = r && r >= now && s && s > now;
            const byDb = dbStatus === 'registration open' || dbStatus === 'registration_open' || dbStatus === 'registration-open';
            return byDates || byDb;
          }
          if (sf === 'past') {
            const byDates = e && e < now;
            const byDb = dbStatus === 'past' || dbStatus === 'ended' || dbStatus === 'completed';
            return byDates || byDb;
          }
          return true;
        })
      : normalized;

    // Further apply simple filters: city, mode, theme
    const furtherFiltered = filtered.filter((h: any) => {
      if (cityFilter && h.location) {
        const parts = String(cityFilter).split(',').map((p: string) => p.trim().toLowerCase()).filter(Boolean);
        const match = parts.length === 0 ? true : parts.some((p: string) => String(h.location).toLowerCase().includes(p));
        if (!match) return false;
      }
      if (modeFilter && h.mode) {
        const parts = String(modeFilter).split(',').map((p: string) => p.trim().toLowerCase()).filter(Boolean);
        const match = parts.length === 0 ? true : parts.some((p: string) => String(h.mode).toLowerCase().includes(p));
        if (!match) return false;
      }
      if (themeFilter && h.theme) {
        const parts = String(themeFilter).split(',').map((p: string) => p.trim().toLowerCase()).filter(Boolean);
        const themes = Array.isArray(h.theme) ? h.theme : [h.theme];
        const match = parts.length === 0 ? true : parts.some((p: string) => themes.some((t: any) => String(t).toLowerCase().includes(p)));
        if (!match) return false;
      }
      return true;
    });

    return res.status(200).json({
      message: "Hackathons retrieved successfully.",
      hackathons: furtherFiltered
    });

  } catch (error: any) {
    console.error("Get All Hackathons Error:", error.message);
    return res.status(500).json({ message: "Failed to retrieve hackathons", details: error.message });
  }
};

// 3. Get Hackathon Detail by ID
export const getHackathonDetailController = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const headerHackathonId = req.header('x-hackathon-id');

    // Optional: log if header differs
    if (headerHackathonId && headerHackathonId !== id) {
      console.warn(`Header hackathon id (${headerHackathonId}) differs from param id (${id})`);
    }

    const { data, error } = await supabase
      .from('Hackathons')
      .select(`
        id,
        name,
        slug,
        status,
        submission_deadline,
        max_team_size,
        event_info_json,
        banner,
        created_at,
        updated_at
      `)
      .eq('id', id)
      .single();

    if (error) throw error;
    if (!data) return res.status(404).json({ message: 'Hackathon not found' });

    const info = data.event_info_json || {};
    const mapped = {
      id: data.id,
      name: data.name,
      slug: data.slug,
      status: data.status,
      submission_deadline: data.submission_deadline,
      max_team_size: data.max_team_size,
      created_at: data.created_at,
      updated_at: data.updated_at,
      start_date: info.start_date || null,
      end_date: info.end_date || null,
      registration_deadline: info.registration_deadline || null,
      organizer_name: info.organizer_name || info.organizer || null,
      organizer_logo: info.organizer_logo || info.organizer_logo_url || null,
      location: info.location || info.city || null,
      venue: info.venue || null,
      timezone: info.timezone || null,
      mode: info.mode || null,
      description: info.description || null,
      theme: info.theme || info.themes || [],
      prizes: info.prizes || null,
      requirements: info.requirements || null,
      banner_url: info.banner_url || data.banner || info.hero_image || null,
      banner_gradient: info.banner_gradient || null,
      discord_url: info.discord_url || info.discord || null,
      registration_url: info.registration_url || info.registration_link || null,
      is_registration_open: (typeof info.is_registration_open === 'boolean') ? info.is_registration_open : null,
      registrations_count: (info.registrations_count !== undefined) ? info.registrations_count : null,
      teams_count: (info.teams_count !== undefined) ? info.teams_count : null,
      acceptance_rate: (info.acceptance_rate !== undefined) ? info.acceptance_rate : null,
      social_links: info.social_links || info.social || null,
      schedule: info.schedule || null,
      rules: info.rules || info.rules_text || null,
      raw_event_info: info
    };

    return res.status(200).json({ message: 'Hackathon retrieved successfully', hackathon: mapped });

  } catch (error: any) {
    console.error('Get Hackathon Detail Error:', error.message);
    return res.status(500).json({ message: 'Failed to retrieve hackathon', details: error.message });
  }
};

// GET /api/public/users/:id/wins - count leaderboard wins (rank <= 3) for a given user
export const getUserWinsController = async (req: Request, res: Response): Promise<any> => {
  try {
    const userId = req.params.id;
    if (!userId) return res.status(400).json({ message: 'Missing user id' });

    // 1. Fetch all team ids where this user is a member
    const { data: memberships, error: mErr } = await supabase
      .from('TeamMembers')
      .select('team_id')
      .eq('user_id', userId);

    if (mErr) throw mErr;

    const teamIds = (memberships || []).map((r: any) => r.team_id).filter(Boolean);
    if (teamIds.length === 0) {
      return res.status(200).json({ message: 'Wins calculated', wins: 0, teams: [] });
    }

    // 2. Count leaderboard rows where team_id in teamIds, rank <= 3 and is_published = true
    const { data: winsData, error: wErr } = await supabase
      .from('Leaderboard')
      .select('team_id, rank, final_score')
      .in('team_id', teamIds)
      .lte('rank', 3)
      .eq('is_published', true);

    if (wErr) throw wErr;

    const winsCount = (winsData || []).length;

    return res.status(200).json({ message: 'Wins calculated', wins: winsCount, teams: winsData || [] });
  } catch (error: any) {
    console.error('Controller Error [getUserWinsController]:', (error as any)?.message || error);
    return res.status(500).json({ message: 'Server Error', details: (error as any)?.message || String(error) });
  }
};

// GET /api/public/users/:id/participation - count distinct hackathons the user participated in
export const getUserParticipationController = async (req: Request, res: Response): Promise<any> => {
  try {
    const userId = req.params.id;
    if (!userId) return res.status(400).json({ message: 'Missing user id' });

    // 1. Teams where the user is a member
    const { data: memberships, error: mErr } = await supabase
      .from('TeamMembers')
      .select('team_id')
      .eq('user_id', userId);

    if (mErr) throw mErr;

    const teamIds = (memberships || []).map((r: any) => r.team_id).filter(Boolean);

    // 2. Collect hackathon_ids from Teams for those teamIds
    const hackathonIds = new Set<string | number>();
    if (teamIds.length > 0) {
      const { data: teamsData, error: tErr } = await supabase
        .from('Teams')
        .select('id, hackathon_id')
        .in('id', teamIds as any[]);
      if (tErr) throw tErr;
      (teamsData || []).forEach((t: any) => { if (t.hackathon_id) hackathonIds.add(String(t.hackathon_id)); });
    }

    // 3. Also include hackathon_ids from Submissions where team_id in teamIds
    // Note: Submissions table does not have a user_id column in this schema — rely on team membership
    if (teamIds.length > 0) {
      const { data: subsData, error: sErr } = await supabase
        .from('Submissions')
        .select('hackathon_id')
        .in('team_id', teamIds as any[]);
      if (sErr) throw sErr;
      (subsData || []).forEach((s: any) => { if (s.hackathon_id) hackathonIds.add(String(s.hackathon_id)); });
    }

    // 4. Optionally fetch hackathon titles for display
    const ids = Array.from(hackathonIds);
    let hackathons: any[] = [];
    if (ids.length > 0) {
      const { data: hData, error: hErr } = await supabase
        .from('Hackathons')
        .select('id, name')
        .in('id', ids as any[]);
      if (!hErr && hData) hackathons = hData;
    }

    return res.status(200).json({ message: 'Participation calculated', count: hackathonIds.size, hackathons });
  } catch (error: any) {
    console.error('Controller Error [getUserParticipationController]:', (error as any)?.message || error);
    return res.status(500).json({ message: 'Server Error', details: (error as any)?.message || String(error) });
  }
};