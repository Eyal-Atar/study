# WhatsNext

(formerly StudyFlow / Archie)

A mobile-first web app that tells students the next thing to study for their exams. In development by Eyal Atar.

**Live:** https://whatsnext-41b.pages.dev

<p>
  <img src="screenshots/1-exams-found.png" width="200" alt="Exams read from a photo of the exam schedule">
  <img src="screenshots/2-next.png" width="200" alt="The main screen: the next thing to study">
  <img src="screenshots/3-done.png" width="200" alt="A finished study session">
  <img src="screenshots/4-calendar.png" width="200" alt="The study calendar">
</p>

## What it does

Builds a daily study plan from exam dates, course material and free time, and re-plans when a session is missed. Reads exam-schedule and timetable photos with the Claude API. Hebrew and English, installable on the phone.

## Built with

React, TypeScript, Python, FastAPI, PostgreSQL (Supabase), Fly.io, Cloudflare Pages.

## Engineering

A deterministic planner tested with property-based tests, row-level security in the database, thousands of automated tests, and an evaluation set for the AI output.

The source code is private. Happy to walk through it on request.
