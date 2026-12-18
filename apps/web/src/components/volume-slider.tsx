import { changeSettings, useSettings } from '../lib/settings';
// One level for every preview. All the way down mutes, and keeps the last level
// for when the sound is turned on again.
export function VolumeSlider({
  sound,
  ...input
}: { sound: boolean } & Pick<React.ComponentProps<'input'>, 'tabIndex'>) {
  const { volume } = useSettings();
  return (
    <input
      {...input}
      type="range"
      min={0}
      max={100}
      step={5}
      value={sound ? volume : 0}
      aria-label="Preview volume"
      onChange={(event) => {
        const level = Number(event.target.value);
        changeSettings(
          level ? { volume: level, sound: true } : { sound: false },
        );
      }}
      className="volume-slider"
    />
  );
}
