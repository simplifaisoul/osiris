import { describe, expect, it } from 'vitest';
import { toAsfinagCamera, type AsfinagWebcam } from './asfinag';

const row = (extra: Partial<AsfinagWebcam> = {}): AsfinagWebcam => ({
  wcs_id: 'A01_0123', wgs84_lat: 48.2027, wgs84_lon: 16.3681, position_txt: 'A23, Wien',
  url_campic: 'https://webcams2.asfinag.at/webcamviewer/CamPicServlet?wcsid=A01_0123', ...extra,
});

describe('ASFINAG cameras', () => {
  it('keeps a camera where the list puts it', () => {
    expect(toAsfinagCamera(row())).toMatchObject({ id: 'asfinag-A01_0123', lat: 48.2027, lng: 16.3681 });
  });

  it("puts Upper Austria's cameras, listed latitude-for-longitude, back in Linz", () => {
    const cam = toAsfinagCamera(row({ wcs_id: 'LOOE_a612KAM1', wgs84_lat: 14.25767, wgs84_lon: 48.27363 }));
    expect(cam).toMatchObject({ lat: 48.27363, lng: 14.25767 });
  });

  it('leaves out a camera that is outside the area either way round', () => {
    expect(toAsfinagCamera(row({ wgs84_lat: 10.5, wgs84_lon: 20.5 }))).toBeNull();
  });
});
