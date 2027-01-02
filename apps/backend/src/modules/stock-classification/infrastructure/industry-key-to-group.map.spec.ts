import {
  INDUSTRY_KEY_TO_GROUP,
  mapIndustryKeyToGroup,
} from './industry-key-to-group.map';
import { GICS_INDUSTRY_GROUPS } from '../domain/value-objects/gics-industry-group';

describe('mapIndustryKeyToGroup', () => {
  it('maps coking-coal to Materials', () => {
    expect(mapIndustryKeyToGroup('coking-coal')).toBe('Materials');
  });

  it('maps business-equipment-supplies to Commercial & Professional Services', () => {
    expect(mapIndustryKeyToGroup('business-equipment-supplies')).toBe(
      'Commercial & Professional Services',
    );
  });

  it.each([['unknown-industry'], [''], ['   ']])(
    'returns null for %j',
    (key) => {
      expect(mapIndustryKeyToGroup(key)).toBeNull();
    },
  );

  it('maps every key to one of the 25 GICS industry groups', () => {
    expect(GICS_INDUSTRY_GROUPS).toHaveLength(25);
    expect(
      Object.entries(INDUSTRY_KEY_TO_GROUP).filter(
        ([, group]) =>
          !(GICS_INDUSTRY_GROUPS as readonly string[]).includes(group),
      ),
    ).toEqual([]);
  });
});
