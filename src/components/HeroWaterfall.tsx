import { useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { LANDING_NFT_COLLECTION } from '../utils/landingArtworks';

export function HeroWaterfall() {
  const [paused, setPaused] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const stackCards = LANDING_NFT_COLLECTION.filter((item) => item.role === 'stack');
  const fallingCards = LANDING_NFT_COLLECTION.filter((item) => item.role === 'falling');

  return (
    <div
      data-testid="hero-waterfall-stage"
      data-paused={paused ? 'true' : 'false'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      style={{ clipPath: 'inset(-2rem -8% -1.5rem -8%)' }}
      className="mm-waterfall-stage relative w-full select-none cursor-default"
      aria-hidden="true"
    >
      {/* Cascading NFT Waterfall (6 tumbling cards falling onto the pile) */}
      {fallingCards.map((item) => {
        const pose = item.fallPose;
        if (!pose) return null;

        const waterfallVars: CSSProperties = {
          left: `${pose.leftPct}%`,
          bottom: '24%',
          zIndex: pose.zIndex,
          ['--mm-x-start' as string]: `${pose.startXPct}`,
          ['--mm-x-end' as string]: `${pose.endXPct}`,
          ['--mm-rot-start' as string]: `${pose.startRotateDeg}deg`,
          ['--mm-rot-mid' as string]: `${pose.midRotateDeg}deg`,
          ['--mm-rot-end' as string]: `${pose.endRotateDeg}deg`,
          ['--mm-scale' as string]: `${pose.scale}`,
          ['--mm-dur' as string]: `${pose.durationSec}s`,
          ['--mm-delay' as string]: `${pose.delaySec}s`,
        };

        return (
          <div
            key={item.id}
            style={waterfallVars}
            className="mm-waterfall-falling mm-waterfall-card absolute pointer-events-none select-none"
          >
            <div
              style={{ aspectRatio: `${item.width} / ${item.height}` }}
              className="w-full rounded-2xl overflow-hidden border border-[#FFF8EE]/90 shadow-[0_20px_38px_-12px_rgba(31,25,22,0.34)] p-2.5 bg-[#FFF8EE]/58 backdrop-blur-md flex items-center justify-center"
            >
              <img
                src={item.imageUrl}
                alt={item.title}
                width={item.width}
                height={item.height}
                loading="eager"
                className="w-full h-full object-contain block select-none pointer-events-none rounded-lg"
              />
            </div>
          </div>
        );
      })}

      {/* Staggered Resting NFT Stack Base (6 layered artworks) */}
      {stackCards.map((item, idx) => {
        const pose = item.stackPose;
        if (!pose) return null;

        return (
          <motion.div
            key={item.id}
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, y: -24, rotate: pose.rotateDeg - 6, scale: pose.scale * 0.92 }
            }
            animate={{
              opacity: 1,
              y: 0,
              rotate: pose.rotateDeg,
              scale: pose.scale,
            }}
            transition={{
              duration: 0.65,
              delay: 0.06 * idx,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              left: `${pose.leftPct}%`,
              bottom: `${pose.bottomPct}%`,
              zIndex: pose.zIndex,
            }}
            className="mm-waterfall-card absolute pointer-events-none select-none"
          >
            <div
              style={{ aspectRatio: `${item.width} / ${item.height}` }}
              className="w-full rounded-2xl overflow-hidden border border-[#FFF8EE]/90 shadow-[0_18px_34px_-10px_rgba(31,25,22,0.3)] p-2.5 bg-[#FFF8EE]/58 backdrop-blur-md flex items-center justify-center"
            >
              <img
                src={item.imageUrl}
                alt={item.title}
                width={item.width}
                height={item.height}
                loading="eager"
                className="w-full h-full object-contain block select-none pointer-events-none rounded-lg"
              />
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
