import {
  buildMontureSearchText,
  formaterDimensions,
  normalizeMontureSearch,
  parseReferenceMonture,
  tokenizeMontureSearch,
} from './monture-identity';

describe('monture identity helpers', () => {
  it('parses a compact model, color code, and frame dimensions', () => {
    expect(parseReferenceMonture('GG0447S 002 56□18 145')).toEqual({
      reference: 'GG0447S',
      codeCouleur: '002',
      calibre: 56,
      pont: 18,
      branche: 145,
    });
  });

  it('parses split Ray-Ban model references and dimensions', () => {
    expect(parseReferenceMonture('RB 5154 2000 49□21 140')).toEqual({
      reference: 'RB 5154',
      codeCouleur: '2000',
      calibre: 49,
      pont: 21,
      branche: 140,
    });
  });

  it('normalizes accents, separators, and the frame-size symbol consistently', () => {
    expect(buildMontureSearchText(['Gucci', 'GG0447S', 'Noir', '56 □ 18 · 145'])).toBe(
      'guccigg0447snoir5618145',
    );
    expect(normalizeMontureSearch('Écaillé □ 52-18')).toBe('ecaille5218');
    expect(tokenizeMontureSearch('Écaillé □ 52-18')).toEqual([
      'ecaille',
      '52',
      '18',
    ]);
  });

  it('formats all three dimensions or returns an empty value for incomplete data', () => {
    expect(formaterDimensions(56, 18, 145)).toBe('56 □ 18 · 145');
    expect(formaterDimensions(56, null, 145)).toBe('');
  });
});
