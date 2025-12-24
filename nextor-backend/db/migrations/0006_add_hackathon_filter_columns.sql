-- Migration: add filter columns to Hackathons
-- Adds cities, modes, themes as text[] columns to support frontend filtering
ALTER TABLE public."Hackathons"
  ADD COLUMN IF NOT EXISTS cities text[],
  ADD COLUMN IF NOT EXISTS modes text[],
  ADD COLUMN IF NOT EXISTS themes text[];

-- Optional: set default empty arrays for existing rows
UPDATE public."Hackathons" SET cities = array[]::text[] WHERE cities IS NULL;
UPDATE public."Hackathons" SET modes = array[]::text[] WHERE modes IS NULL;
UPDATE public."Hackathons" SET themes = array[]::text[] WHERE themes IS NULL;

-- Create GIN indexes to speed up searches on array columns (optional)
CREATE INDEX IF NOT EXISTS idx_hackathons_cities_gin ON public."Hackathons" USING GIN (cities);
CREATE INDEX IF NOT EXISTS idx_hackathons_modes_gin ON public."Hackathons" USING GIN (modes);
CREATE INDEX IF NOT EXISTS idx_hackathons_themes_gin ON public."Hackathons" USING GIN (themes);
