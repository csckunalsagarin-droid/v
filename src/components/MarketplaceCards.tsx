import React from 'react';
import { ArrowRight, CheckCircle2, Code2, Cpu, Database } from 'lucide-react';

interface MarketplaceCardsProps {
  onSelectMarketplace: (type: 'software' | 'ai_model' | 'data') => void;
  compact?: boolean;
}

const MARKETPLACES: Array<{
  type: 'software' | 'ai_model' | 'data';
  title: string;
  subtitle: string;
  ctaLabel: string;
  image: string;
  highlights: string[];
  gradientClass: string;
  borderClass: string;
  imageBgClass: string;
  ctaTextClass: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  {
    type: 'software',
    title: 'Software Marketplace',
    subtitle: 'Discover, Buy and Sell Verified Software & Applications.',
    ctaLabel: 'Explore Software',
    image: '/src/assets/images/card_software_3d_1796128153538.jpg',
    highlights: ['Verified Builds & Checksums', 'Instant License Access', 'Protected Transactions'],
    gradientClass: 'from-blue-600/95 via-blue-700/95 to-blue-950/95',
    borderClass: 'border-sky-400/40 hover:border-sky-300/75',
    imageBgClass: 'bg-[#0B2568]',
    ctaTextClass: 'text-blue-700',
    Icon: Code2,
  },
  {
    type: 'ai_model',
    title: 'AI Model Marketplace',
    subtitle: 'Explore, Evaluate and License Verified AI Models.',
    ctaLabel: 'Explore AI Models',
    image: '/src/assets/images/card_aimodel_3d_1796128153474.jpg',
    highlights: ['Structured Model Cards', 'Flexible Commercial Licensing', 'Verification Reports'],
    gradientClass: 'from-violet-600/95 via-purple-700/95 to-purple-950/95',
    borderClass: 'border-violet-400/40 hover:border-violet-300/75',
    imageBgClass: 'bg-[#2E1065]',
    ctaTextClass: 'text-violet-700',
    Icon: Cpu,
  },
  {
    type: 'data',
    title: 'Data Marketplace',
    subtitle: 'Find, Inspect and Acquire Structured Datasets.',
    ctaLabel: 'Explore Data',
    image: '/src/assets/images/card_data_3d_1796128154857.jpg',
    highlights: ['Schema & Format Profiles', 'PII Compliance Checks', 'Multi-Format Delivery'],
    gradientClass: 'from-emerald-600/95 via-emerald-700/95 to-emerald-950/95',
    borderClass: 'border-emerald-400/40 hover:border-emerald-300/75',
    imageBgClass: 'bg-[#064E3B]',
    ctaTextClass: 'text-emerald-800',
    Icon: Database,
  },
];

export const MarketplaceCards: React.FC<MarketplaceCardsProps> = ({
  onSelectMarketplace,
  compact = false,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
      {MARKETPLACES.map((card) => {
        const Icon = card.Icon;
        return (
          <button
            key={card.type}
            type="button"
            onClick={() => onSelectMarketplace(card.type)}
            className={`group text-left rounded-2xl overflow-hidden bg-gradient-to-b ${card.gradientClass} border ${card.borderClass} shadow-[0_14px_34px_-12px_rgba(2,6,23,0.65)] hover:shadow-[0_20px_42px_-12px_rgba(2,6,23,0.8)] hover:-translate-y-1 transition-all duration-200 flex flex-col h-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
          >
            {!compact && (
              <div className={`aspect-[16/10] w-full overflow-hidden relative ${card.imageBgClass}`}>
                <img
                  src={card.image}
                  alt={card.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                <div className="absolute top-3.5 left-3.5 w-10 h-10 rounded-xl bg-black/40 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-sm">
                  <Icon className="w-5 h-5 text-white" />
                </div>
              </div>
            )}

            <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                {compact && (
                  <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shadow-inner">
                    <Icon className="w-5 h-5 text-white" />
                  </div>
                )}
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-lg tracking-tight text-white leading-snug">
                    {card.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-white/85 leading-relaxed">
                    {card.subtitle}
                  </p>
                </div>

                {!compact && (
                  <ul className="space-y-2 pt-1 border-t border-white/15">
                    {card.highlights.map((h) => (
                      <li
                        key={h}
                        className="flex items-center gap-2 text-xs text-white/90 leading-snug"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-white/90 shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-1">
                <span
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white ${card.ctaTextClass} text-xs font-bold shadow-sm group-hover:shadow-md group-hover:gap-2.5 transition-all whitespace-nowrap`}
                >
                  <span>{card.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
