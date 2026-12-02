"use client";

import Navbar from "../../components/Navbar";
import PageTransition from "../../components/PageTransition";
import { ToastProvider } from "../../components/ToastProvider";
import TrafficSection from "../../components/settings/TrafficSection";

export default function TrafficPage() {
  return (
    <ToastProvider>
      <div className="min-h-screen pb-16">
        <Navbar />
        <PageTransition>
          <main className="mx-auto max-w-7xl px-4 pt-24 sm:px-6 lg:px-8">
            <TrafficSection />
          </main>
        </PageTransition>
      </div>
    </ToastProvider>
  );
}
