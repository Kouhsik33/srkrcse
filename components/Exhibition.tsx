'use client';

import { MotionConfig } from 'motion/react';
import { useCallback, useRef, useState } from 'react';
import type { ClearZone, Photo } from '@/lib/types';
import { AtmosphereOverlay } from './Atmosphere';
import { CentralTitle } from './CentralTitle';
import { GroupTray } from './GroupTray';
import { FindClassmate } from './FindClassmate';
import { GateIntro } from './GateIntro';
import { IdWall, type IdWallHandle } from './IdWall';
import { MemoryLightbox, type FocusState } from './MemoryLightbox';
import { ParallaxProvider } from './Parallax';
import { PosterSky } from './PosterSky';
import { SkySignatures } from './SkySignatures';
import { FloatingNote } from './FloatingNote';
import { ShirtsBar } from './shirts/ShirtsBar';
import { ShirtsProvider, useShirts } from './shirts/ShirtsHub';
import styles from './Exhibition.module.css';

interface Props {
  group: Photo[];
  individual: Photo[];
}

export function Exhibition(props: Props) {
  return (
    <ShirtsProvider photos={props.individual}>
      <Wall {...props} />
    </ShirtsProvider>
  );
}

function Wall({ group, individual }: Props) {
  const shirts = useShirts();
  const [focus, setFocus] = useState<FocusState | null>(null);
  const [scrolling, setScrolling] = useState(false);
  const [titleZone, setTitleZone] = useState<ClearZone | null>(null);
  const wall = useRef<IdWallHandle>(null);
  const find = useCallback((reg: string) => wall.current?.find(reg) ?? false, []);

  const openPortrait = useCallback((index: number) => setFocus({ variant: 'portrait', index }), []);
  const openGroup = useCallback((index: number) => setFocus({ variant: 'group', index }), []);
  const changeFocus = useCallback((index: number) => setFocus((f) => (f ? { ...f, index } : f)), []);
  const closeFocus = useCallback(() => setFocus(null), []);

  return (
    <MotionConfig reducedMotion="user">
      <ParallaxProvider>
        <div className={styles.backdrop} aria-hidden>
          <PosterSky />
          <SkySignatures />
        </div>
        <main className={styles.stage}>
          <IdWall
            ref={wall}
            photos={individual}
            paused={focus !== null || shirts.isOpen}
            keepClear={titleZone}
            onOpen={openPortrait}
            onScrollingChange={setScrolling}
          />
          <GroupTray photos={group} visible={!scrolling} onOpen={openGroup} />
          <AtmosphereOverlay active={focus === null} />
        </main>

        <MemoryLightbox
          state={focus}
          group={group}
          portraits={individual}
          onChange={changeFocus}
          onClose={closeFocus}
        />
        <GateIntro />
        <CentralTitle onMeasure={setTitleZone} members={individual.length} />
        <FindClassmate photos={individual} hidden={focus !== null} onFind={find} />
        <ShirtsBar hidden={focus !== null} />
        <FloatingNote hidden={focus !== null || scrolling || shirts.isOpen} />
      </ParallaxProvider>
    </MotionConfig>
  );
}
