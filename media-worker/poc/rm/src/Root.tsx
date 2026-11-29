import { Composition } from 'remotion';
import { Overlay, type Props } from './Overlay';

const defaultProps: Props = { title: 'How I Edit Videos', name: 'Shubham Ambastha', role: 'Creator', accent: '#1F6FEB' };

export const Root = () => (
  <Composition id="Overlay" component={Overlay} durationInFrames={150} fps={30} width={1920} height={1080} defaultProps={defaultProps} />
);
