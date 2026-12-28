# AI Job Automation & Application Tracker

Full-stack job discovery and application workflow platform built with **Next.js**, **Prisma**, **Google Gemini AI**, **Puppeteer**, and a companion **Chrome Extension**.

## Key Features

- **Job & Company Tracking:** Manage job listings and company targets (`Job` and `Config` Prisma models, `/companies`, `/config`)
- **AI-Assisted Workflows:** Content analysis and PDF resume parsing via `@google/generative-ai` and `pdf-parse`
- **Browser Automation & Extension:** Automated scraping/application workflows using `puppeteer` / `puppeteer-extra-plugin-stealth` alongside a `chrome-extension/` companion
- **Email Notifications:** Outbound notifications powered by `nodemailer`

## Tech Stack

- **Framework:** Next.js (App Router), React, TypeScript
- **Database & ORM:** Prisma (`@prisma/client`)
- **AI & Automation:** Google Generative AI, Puppeteer (+ Stealth plugin), PDF Parse, Chrome Extension
- **UI & Feedback:** Tailwind CSS, Lucide Icons, React Hot Toast

## Getting Started

```bash
git clone https://github.com/TanvirAhmed-1/ai-job-project.git
cd ai-job-project
npm install
npx prisma generate
npm run dev
```

Available scripts: `npm run dev`, `npm run build`, `npm run start`, `npm run lint`.