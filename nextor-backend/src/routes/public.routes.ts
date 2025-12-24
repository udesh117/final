import { Router } from "express";
import { getPublicLeaderboardController, getActiveHackathonsController, getAllHackathonsController, getHackathonDetailController, getUserWinsController, getUserParticipationController } from "../controllers/public.controller";

const router = Router();

// This route uses NO authentication middleware.

// 1. GET /api/public/leaderboard (Get Published Leaderboard)
router.get("/leaderboard", getPublicLeaderboardController); 

// 2. GET /api/public/hackathons/active (Get List of Active Hackathons)
router.get("/hackathons/active", getActiveHackathonsController);

// 3. GET /api/public/hackathons/:id (Get hackathon details)
router.get("/hackathons/:id", getHackathonDetailController);

// 4. GET /api/public/hackathons (Get All Hackathons with optional status filter)
router.get("/hackathons", getAllHackathonsController);

// 5. GET /api/public/users/:id/wins - number of top-3 leaderboard placements for a user
router.get('/users/:id/wins', getUserWinsController);

// 6. GET /api/public/users/:id/participation - count distinct hackathons the user has participated in
router.get('/users/:id/participation', getUserParticipationController);

export default router;