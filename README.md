# HackOnX Platform

A full-stack hackathon management platform with separate frontend and backend applications.

## Project Structure

```
frontend-backed/
├── hackonxdesigns-beta/    # Frontend (React + Vite + TypeScript)
└── nextor-backend/         # Backend (Node.js + Express + TypeScript)
```

## Frontend (`hackonxdesigns-beta`)

React-based frontend application for the HackOnX platform.

### Features
- Participant Portal
- Judge Portal  
- Admin Portal
- Real-time dashboard updates
- Profile management
- Team management
- Submission handling

### Setup
```bash
cd hackonxdesigns-beta
npm install
npm run dev
```

## Backend (`nextor-backend`)

Node.js backend API server for the HackOnX platform.

### Features
- RESTful API
- Authentication & Authorization
- File uploads
- Database integration (Supabase)
- Email notifications

### Setup
```bash
cd nextor-backend
npm install
npm run dev
```

## Environment Variables

Both frontend and backend require environment variables. See `.env.example` files in each directory.

## License

MIT

