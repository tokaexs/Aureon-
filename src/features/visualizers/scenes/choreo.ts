import * as THREE from 'three';
import { audioEngine, type AudioFrame } from '@/utils/audioAnalyser';

export interface PartyAudioSample {
    audio: AudioFrame | null;
    beatActive: boolean;
    bass: number;
    mid: number;
    high: number;
    beatPulse: number;
    beatHit: boolean;
    isBarDownbeat: boolean;
    bpm: number;
    energyNorm: number;
    highEnergyFactor: number;
    strobeScale: number;
}

/** Shared trackId-aware audio sampler and beat-sync/energy gating for all Party sub-modes. */
export function samplePartyAudio(
    dt: number,
    intensity: number,
    trackId: string | undefined,
    isPlaying: boolean,
    beatSync: boolean,
    reducedMotion: boolean,
    vibeEnergy: number,
): PartyAudioSample {
    const audio = beatSync ? audioEngine.sample(dt, intensity, trackId, isPlaying) : null;
    const beatActive = isPlaying && !reducedMotion && beatSync && audio !== null;
    const energyNorm = THREE.MathUtils.clamp((vibeEnergy - 0.68) / 0.54, 0, 1);
    const highEnergyFactor = THREE.MathUtils.clamp((vibeEnergy - 0.85) / 0.35, 0, 1);
    const strobeScale = beatActive ? 0.18 + 0.82 * energyNorm * energyNorm : 0;

    return {
        audio,
        beatActive,
        bass: beatActive && audio ? audio.bass : 0,
        mid: beatActive && audio ? audio.mid : 0,
        high: beatActive && audio ? audio.high : 0,
        beatPulse: beatActive && audio ? audio.beatPulse : 0,
        beatHit: beatActive && audio ? audio.beatHit : false,
        isBarDownbeat: beatActive && audio ? audio.isBarDownbeat : false,
        bpm: audio?.bpm ?? 115,
        energyNorm,
        highEnergyFactor,
        strobeScale,
    };
}

/** Turns the audio signal into stage cues. `scripted` is for simulated audio, which has no real drops. */
export function createDirector() {
    let fast = 0, slow = 0, quiet = 0, cool = 0, last = 0, beats = 0, dim = 0, burst = 0, rush = 0;
    return (dt: number, level: number, pulse: number, scripted: boolean) => {
        const kick = pulse > 0.5 && last <= 0.5;
        last = pulse;
        if (kick) beats++;
        const ease = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-dt * rate));
        fast = ease(fast, level, 5);
        slow = slow || level;
        slow = ease(slow, level, 0.25);
        cool -= dt;

        let low = false, drop = false, build = 0;
        if (scripted) {
            const bar = beats % 32; // 32-beat phrase: build, breakdown, drop
            build = bar >= 20 && bar < 28 ? (bar - 19) / 8 : 0;
            low = bar >= 28;
            drop = kick && beats > 0 && bar === 0;
        } else {
            low = fast < slow * 0.7;
            drop = quiet > 0.8 && fast > slow && cool <= 0;
            quiet = low ? quiet + dt : Math.max(0, quiet - dt * 3);
            build = Math.min(1, Math.max(0, (fast / (slow + 0.001) - 1.05) * 5));
        }
        if (drop) { burst = 1; dim = 0; quiet = 0; cool = 8; }
        dim = ease(dim, low ? 1 : 0, low ? 4 : 12);
        rush = ease(rush, build, 2);
        burst *= Math.exp(-dt * 1.8);
        return { kick, drop, dim, burst, rush };
    };
}

/** Pooled octagonal light rings that race away from the camera. */
export function createPulses(size = 10) {
    const group = new THREE.Group();
    const geo = new THREE.TorusGeometry(1, 0.012, 4, 8);
    geo.rotateZ(Math.PI / 8);
    const rings = Array.from({ length: size }, () => {
        const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
        const ring = new THREE.Mesh(geo, mat);
        ring.scale.set(4.6, 3.3, 1);
        ring.visible = false;
        group.add(ring);
        return ring;
    });
    let next = 0;
    return {
        group,
        fire(hex: string, boost: number) {
            const r = rings[next++ % size];
            r.material.color.set(hex).multiplyScalar(boost);
            r.position.z = -3;
            r.visible = true;
        },
        update(dt: number) {
            for (const r of rings) {
                if (!r.visible) continue;
                r.position.z -= dt * 55;
                r.material.opacity = Math.max(0, 1 + r.position.z / 110);
                r.visible = r.position.z > -110;
            }
        },
        dispose() { geo.dispose(); rings.forEach((r) => r.material.dispose()); },
    };
}

