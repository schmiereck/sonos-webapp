import express from "express";
import { exec } from "child_process";
import * as xml2js from "xml2js";
import path from "path";

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

const port = 3000;
const host = '192.168.2.134';
const speakerIp = '192.168.2.105';

function runCommand(command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec(command, (error, stdout, stderr) => {
      if (error) { return reject(error); }
      if (stderr) { console.error(stderr); }
      resolve(stdout);
    });
  });
}

// --- API Endpoints ---

app.get("/api/status", async (req, res) => {
  const command = `curl -s -X POST -H 'Content-Type: text/xml; charset="utf-8"' -H 'SOAPACTION: "urn:schemas-upnp-org:service:AVTransport:1#GetTransportInfo"' --data '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:GetTransportInfo xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID></u:GetTransportInfo></s:Body></s:Envelope>' http://${speakerIp}:1400/MediaRenderer/AVTransport/Control`;
  try {
    const soapResult = await runCommand(command);
    const parser = new xml2js.Parser();
    const parsedJs = await parser.parseStringPromise(soapResult);
    const transportState = parsedJs['s:Envelope']['s:Body'][0]['u:GetTransportInfoResponse'][0]['CurrentTransportState'][0];
    res.json({ status: transportState });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get status' });
  }
});

app.get("/api/now-playing", async (req, res) => {
    const command = `curl -s -X POST -H 'Content-Type: text/xml; charset="utf-8"' -H 'SOAPACTION: "urn:schemas-upnp-org:service:AVTransport:1#GetPositionInfo"' --data '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:GetPositionInfo xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID></u:GetPositionInfo></s:Body></s:Envelope>' http://${speakerIp}:1400/MediaRenderer/AVTransport/Control`;
    try {
        const soapResult = await runCommand(command);
        const parser = new xml2js.Parser();
        const parsedJs = await parser.parseStringPromise(soapResult);
        
        const trackMetaDataString = parsedJs['s:Envelope']['s:Body'][0]['u:GetPositionInfoResponse'][0]['TrackMetaData'][0];
        if (trackMetaDataString === 'NOT_IMPLEMENTED' || !trackMetaDataString) {
            return res.json({ artist: '', title: '', albumArt: '' });
        }

        const metaParser = new xml2js.Parser();
        const parsedMeta = await metaParser.parseStringPromise(trackMetaDataString);

        const title = parsedMeta['DIDL-Lite']['item'][0]['dc:title'][0];
        const artist = parsedMeta['DIDL-Lite']['item'][0]['dc:creator'][0];
        const albumArtURI = parsedMeta['DIDL-Lite']['item'][0]['upnp:albumArtURI'][0];

        res.json({ artist, title, albumArt: `http://${speakerIp}:1400${albumArtURI}` });

    } catch (error) {
        res.status(500).json({ error: 'Failed to get track info' });
    }
});

app.post("/api/play", async (req, res) => {
  const command = `curl -s -X POST -H 'Content-Type: text/xml; charset="utf-8"' -H 'SOAPACTION: "urn:schemas-upnp-org:service:AVTransport:1#Play"' --data '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:Play xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID><Speed>1</Speed></u:Play></s:Body></s:Envelope>' http://${speakerIp}:1400/MediaRenderer/AVTransport/Control`;
  try {
    await runCommand(command);
    res.json({ success: true, action: 'play' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to send play command' });
  }
});

app.post("/api/pause", async (req, res) => {
  const command = `curl -s -X POST -H 'Content-Type: text/xml; charset="utf-8"' -H 'SOAPACTION: "urn:schemas-upnp-org:service:AVTransport:1#Pause"' --data '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:Pause xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID></u:Pause></s:Body></s:Envelope>' http://${speakerIp}:1400/MediaRenderer/AVTransport/Control`;
  try {
    await runCommand(command);
    res.json({ success: true, action: 'pause' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to send pause command' });
  }
});

app.post("/api/volume", async (req, res) => {
  const { level } = req.body;
  if (level === undefined || typeof level !== 'number' || level < 0 || level > 100) {
    return res.status(400).json({ error: 'Invalid volume level.' });
  }
  const command = `curl -s -X POST -H 'Content-Type: text/xml; charset="utf-8"' -H 'SOAPACTION: "urn:schemas-upnp-org:service:RenderingControl:1#SetVolume"' --data '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:SetVolume xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1"><InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>${level}</DesiredVolume></u:SetVolume></s:Body></s:Envelope>' http://${speakerIp}:1400/MediaRenderer/RenderingControl/Control`;
  try {
    await runCommand(command);
    res.json({ success: true, action: 'setVolume', level: level });
  } catch (error) {
    res.status(500).json({ error: 'Failed to send volume command' });
  }
});

app.listen(port, host, () => {
  console.log('Server listening at http://' + host + ':' + port);
});
