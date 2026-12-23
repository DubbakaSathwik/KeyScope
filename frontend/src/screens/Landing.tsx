"use client";

import { useState, type ReactNode } from "react";
import { TopBar } from "@/components/Brand";
import { LogoMark } from "@/components/Icons";

const STEPS = [
  ["01", "Scan", "Find out what your model supports."],
  ["02", "Test", "Send your own input and read the output."],
  ["03", "Judge", "Ask for a blind score on a text answer."],
] as const;

const WHO = [
  ["For students", "Check a free key before your project depends on it."],
  ["For builders", "See what a model can do before choosing it."],
  ["For the curious", "Try text, image and audio features without writing code."],
] as const;

const FEATURES = [
  ["Text and research", "Ask a question and read the answer with its response time."],
  ["Image analysis", "Add a picture and ask what the model sees."],
  ["Image generation", "Describe a scene and view what comes back."],
  ["Video generation", "Write a prompt and play the clip.", "later"],
  ["Video analysis", "Add a clip and ask what happens in it.", "later"],
  ["Audio", "Turn text into speech, or a recording into text."],
  ["PDF", "Add a document and ask for a summary or a detail.", "later"],
  ["Tool use", "See which function the model decides to call.", "later"],
] as const;

const SECURITY = [
  [
    "Never saved",
    "Your key stays in the open page while you test. It is not saved or logged, and a refresh clears it.",
  ],
  ["Nothing automatic", "No call to a provider runs until you press a button."],
  ["Judge key stays private", "The judge key lives on the server and never reaches your browser."],
] as const;

const FAQ = [
  [
    "What is Keyscope?",
    "A web app for checking an API key and a model before you build with them.",
  ],
  [
    "What works today?",
    "Scanning, text, conversation, image analysis, image generation and audio. Video, PDF and tool use come later.",
  ],
  [
    "Is my API key stored?",
    "No. Your key stays in the open page. Each call passes through our server to your provider, and the server keeps nothing.",
  ],
  [
    "Which providers work?",
    "Gemini and NVIDIA have full test pages. For any other provider, paste one of its code examples to check a key.",
  ],
  [
    "Will testing cost money?",
    "It can. Calls are billed by your provider to your key. Images and speech usually cost the most.",
  ],
  [
    "Why are some pages locked?",
    "The model does not support them, your plan does not include them, or Keyscope does not test them yet.",
  ],
  [
    "How is an answer judged?",
    "A separate judge model scores text answers without being told which model wrote them. Its score is an opinion, not a fact.",
  ],
  [
    "Why do the judge and helper need an access code?",
    "They run on the owner's key, so they are shared with friends by code. Scanning and testing need no code.",
  ],
  ["Do I need to know how to code?", "No. You paste a key, type a model name and press a button."],
] as const;

function Card({ title, text, tag }: { title: string; text: string; tag?: ReactNode }) {
  return (
    <div className="c">
      <h3 className="text-[19px]">{title}</h3>
      <p className="q mt-2">{text}</p>
      {tag && <p className="m q mt-2">{tag}</p>}
    </div>
  );
}

export function Landing({ onHome, onStart }: { onHome: () => void; onStart: () => void }) {
  const [how, setHow] = useState(false);
  return (
    <>
      <TopBar onHome={onHome}>
        <nav className="links" aria-label="Sections">
          <a href="#features">Features</a>
          <a href="#security">Security</a>
          <a href="#about">About me</a>
          <a href="#faq">FAQ</a>
        </nav>
        <button className="b g" onClick={onStart}>
          Open app
        </button>
      </TopBar>
      <main>
        <div className="hero">
          <div className="r">
            <div className="m q">API key and model tester</div>
            <h1 className="big mt-5" tabIndex={-1}>
              Know your key before you build.
            </h1>
            <p className="q mt-[22px] max-w-[460px] text-[18px]">
              Paste a key and a model name. See what it can do, then try it yourself.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className="b" onClick={onStart}>
                Get started
              </button>
              <button className="b g" aria-expanded={how} onClick={() => setHow(!how)}>
                How it works
              </button>
            </div>
            {how && (
              <p className="c r mt-5">
                Add a key, scan the model, then open only the test pages it supports. Nothing runs
                until you press a button.
              </p>
            )}
          </div>
          <div className="flex justify-center">
            <LogoMark size={260} animated />
          </div>
        </div>
        <div className="three">
          {STEPS.map(([number, title, text]) => (
            <div className="c" key={number}>
              <span className="m q">{number}</span>
              <h2 className="mt-12 text-[26px]">{title}</h2>
              <p className="q">{text}</p>
            </div>
          ))}
        </div>
        <section className="sec">
          <h2>Why Keyscope</h2>
          <p className="q max-w-[620px] text-[16px]">
            Trying a new model usually means setting up a project, reading the docs and writing
            code, just to learn what it can do. Keyscope lets you find out first.
          </p>
          <div className="grid">
            {WHO.map(([title, text]) => (
              <Card key={title} title={title} text={text} />
            ))}
          </div>
        </section>
        <section className="sec" id="features">
          <h2>What you can test</h2>
          <p className="q">Only the pages your model supports are unlocked.</p>
          <div className="grid">
            {FEATURES.map(([title, text, later]) => (
              <Card key={title} title={title} text={text} tag={later && "Coming later"} />
            ))}
          </div>
        </section>
        <section className="sec bg-faint" id="security">
          <h2>Your key, your control</h2>
          <p className="q">How Keyscope treats keys.</p>
          <div className="grid">
            {SECURITY.map(([title, text]) => (
              <Card key={title} title={title} text={text} />
            ))}
          </div>
        </section>
        <section className="sec" id="about">
          <h2>About me</h2>
          <div className="mt-6 flex flex-wrap items-start gap-7">
            <div className="av d" aria-hidden="true">
              DS
            </div>
            <div className="max-w-[640px] flex-[1_1_280px]">
              <h3 className="text-[24px]">Dubbaka Sathwik</h3>
              <p className="q m mt-1 mb-3.5">Builder of Keyscope</p>
              <p className="text-[16px]">
                I am a CSIT student at MVSR Engineering College, Hyderabad. I serve as NSS Digital
                Co-Lead and I am an IEEE student member. I also do graphic design and video editing.
              </p>
              <p className="mt-3 text-[16px]">
                I built Keyscope because checking an API key and model should take a minute, not a
                whole project setup.
              </p>
            </div>
          </div>
        </section>
        <section className="sec" id="faq">
          <h2>Questions</h2>
          <div className="mt-3 max-w-[760px]">
            {FAQ.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="sec bg-ink text-center text-paper">
          <h2>Ready to look inside your key?</h2>
          <p className="text-dash">It takes about a minute.</p>
          <button className="b g mt-5" onClick={onStart}>
            Get started
          </button>
        </section>
      </main>
      <footer className="sec flex flex-wrap justify-between gap-4 py-7">
        <span>Keyscope</span>
        <span className="q">Built by Dubbaka Sathwik</span>
        <span className="q">2026</span>
      </footer>
    </>
  );
}
