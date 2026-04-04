const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { Jimp } = require('jimp');

const { ensureDirectory } = require('./helpers');

const faceStorageDirectory = path.join(__dirname, '..', 'storage', 'faces');

function parseImageData(imageData) {
  const match = String(imageData || '').match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data supplied.');
  }

  const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
  return {
    extension,
    buffer: Buffer.from(match[2], 'base64'),
  };
}

async function saveFaceImage({ userId, imageData }) {
  ensureDirectory(faceStorageDirectory);
  const { extension, buffer } = parseImageData(imageData);
  const fileName = `${userId}-${crypto.randomUUID()}.${extension}`;
  const filePath = path.join(faceStorageDirectory, fileName);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

async function removeFaceImage(filePath) {
  if (!filePath) {
    return;
  }

  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn('Unable to remove stored face image.', error.message);
    }
  }
}

async function prepareImage(input) {
  const image = await Jimp.read(input);
  image.resize({ w: 64, h: 64 }).greyscale();
  return image;
}

function scoreImages(referenceImage, probeImage) {
  const referencePixels = referenceImage.bitmap.data;
  const probePixels = probeImage.bitmap.data;
  const totalPixels = referencePixels.length / 4;

  let difference = 0;

  for (let index = 0; index < referencePixels.length; index += 4) {
    difference += Math.abs(referencePixels[index] - probePixels[index]);
  }

  const averageDifference = difference / totalPixels;
  return Math.max(0, 1 - averageDifference / 255);
}

async function compareFaceImage({ storedImagePath, probeImageData }) {
  const { buffer } = parseImageData(probeImageData);
  const referenceImage = await prepareImage(storedImagePath);
  const probeImage = await prepareImage(buffer);
  const similarity = scoreImages(referenceImage, probeImage);

  return {
    similarity,
    matched: similarity >= 0.68,
  };
}

module.exports = {
  compareFaceImage,
  removeFaceImage,
  saveFaceImage,
};

