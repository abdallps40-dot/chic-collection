import React from 'react';
import { BrandLogo } from './BrandLogo';

export const SplashScreen: React.FC = () => {
  return (
    <div className="fixed inset-0 z-[100] bg-[#171717] flex flex-col items-center justify-center px-6">
      <div className="flex flex-col items-center animate-fade-in-up">
        <BrandLogo size="lg" variant="light" className="flex-col text-center gap-5" />
        <p className="mt-4 text-xs tracking-[0.22em] text-[#C6A46C]/90 uppercase font-medium">
          Boutique Management Suite
        </p>
        <div className="mt-10 w-36 h-[2px] bg-[#292929] rounded-full overflow-hidden">
          <div className="h-full w-1/2 bg-gradient-to-r from-[#C6A46C] to-[#EDE7DE] rounded-full animate-pulse-soft" />
        </div>
      </div>
    </div>
  );
};
