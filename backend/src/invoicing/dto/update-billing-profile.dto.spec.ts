import 'reflect-metadata';
import { TypeArticleStock } from '@prisma/client';
import { validate } from 'class-validator';
import {
  StoreVatRateDto,
  UpdateBillingProfileDto,
} from './update-billing-profile.dto';

describe('UpdateBillingProfileDto', () => {
  it('accepts empty optional contact fields', async () => {
    const dto = Object.assign(new UpdateBillingProfileDto(), {
      raison_sociale: 'Optique Test',
      adresse_fiscale: 'Adresse boutique',
      identifiant_fiscal: 'MF-1',
      registre_commerce: '',
      telephone: '',
      email: '',
      format_numero_facture: 'FAC-{SEQ:6}',
      format_numero_avoir: 'AV-{SEQ:6}',
      montant_timbre: '0',
      timbre_a_rendre_avoir: false,
      taux_tva: Object.values(TypeArticleStock).map((categorie) =>
        Object.assign(new StoreVatRateDto(), {
          categorie,
          taux: '0',
          effectif_le: '2026-01-01',
        }),
      ),
    });

    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects missing required fiscal values and an unset stamp rule', async () => {
    const dto = Object.assign(new UpdateBillingProfileDto(), {
      raison_sociale: '',
      adresse_fiscale: '',
      identifiant_fiscal: '',
      format_numero_facture: '',
      format_numero_avoir: '',
      montant_timbre: '0',
      timbre_a_rendre_avoir: null,
      taux_tva: Object.values(TypeArticleStock).map((categorie) =>
        Object.assign(new StoreVatRateDto(), {
          categorie,
          taux: '0',
          effectif_le: '2026-01-01',
        }),
      ),
    });

    const errors = await validate(dto);
    const invalidFields = errors.map((error) => error.property);

    expect(invalidFields).toEqual(
      expect.arrayContaining([
        'raison_sociale',
        'adresse_fiscale',
        'identifiant_fiscal',
        'format_numero_facture',
        'format_numero_avoir',
        'timbre_a_rendre_avoir',
      ]),
    );
  });
});
