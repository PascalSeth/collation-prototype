import { NextResponse } from 'next/server';
import prisma from '../../../../../lib/prisma';

const COMPLETE_GHANA_ELECTORAL_DATA = [
  {
    name: 'Greater Accra',
    code: 'GAR',
    coordinator: 'Elizabeth Sackey',
    constituencies: [
      {
        name: 'Ayawaso Central',
        code: 'AYW_CTR',
        centers: [
          { name: 'Kokomlemle Primary School A', code: 'GAR_AC01A', voters: 650 },
          { name: 'Kokomlemle Primary School B', code: 'GAR_AC01B', voters: 580 },
          { name: 'Alajo Community Center', code: 'GAR_AC02', voters: 720 },
          { name: 'Kotobabi Police Station Square', code: 'GAR_AC03', voters: 610 },
        ],
      },
      {
        name: 'Ayawaso West Wuogon',
        code: 'AYW_WST',
        centers: [
          { name: 'Legon Hall Dining Room', code: 'GAR_AW01', voters: 850 },
          { name: 'University Primary School Legon', code: 'GAR_AW02', voters: 600 },
          { name: 'Bawaleshie Presby School', code: 'GAR_AW03', voters: 540 },
          { name: 'East Legon Police Station Lawn', code: 'GAR_AW04', voters: 710 },
        ],
      },
      {
        name: 'Dome Kwabenya',
        code: 'DME_KWB',
        centers: [
          { name: 'Dome Market Square Center A', code: 'GAR_DK01', voters: 710 },
          { name: 'Kwabenya Community School', code: 'GAR_DK02', voters: 630 },
          { name: 'Atomic Hills Basic School', code: 'GAR_DK03', voters: 590 },
          { name: 'Taifa Community Park', code: 'GAR_DK04', voters: 820 },
        ],
      },
      {
        name: 'Ablekuma South',
        code: 'ABL_STH',
        centers: [
          { name: 'Korle Gonno Methodist School', code: 'GAR_AS01', voters: 480 },
          { name: 'Mamprobi Sempe Primary', code: 'GAR_AS02', voters: 520 },
          { name: 'Chorkor Police Station', code: 'GAR_AS03', voters: 670 },
        ],
      },
      {
        name: 'Odododiodioo',
        code: 'ODD_DDO',
        centers: [
          { name: 'Jamestown Community Center', code: 'GAR_OD01', voters: 640 },
          { name: 'Ussher Fort Square', code: 'GAR_OD02', voters: 580 },
          { name: 'Ga Mashie Palace Lawn', code: 'GAR_OD03', voters: 750 },
        ],
      },
      {
        name: 'Klottey Korle',
        code: 'KLT_KRL',
        centers: [
          { name: 'Osu Salem Presby School', code: 'GAR_KK01', voters: 690 },
          { name: 'Adabraka Sahara Park', code: 'GAR_KK02', voters: 530 },
        ],
      },
      {
        name: 'Madina',
        code: 'MDN_GAR',
        centers: [
          { name: 'Madina Social Welfare School', code: 'GAR_MD01', voters: 810 },
          { name: 'Zongo Junction Market', code: 'GAR_MD02', voters: 760 },
        ],
      },
      {
        name: 'Ashaiman',
        code: 'ASH_MAN',
        centers: [
          { name: 'Ashaiman Government School', code: 'GAR_AM01', voters: 920 },
          { name: 'Tulaku Market Square', code: 'GAR_AM02', voters: 840 },
        ],
      },
    ],
  },
  {
    name: 'Ashanti',
    code: 'ASH',
    coordinator: 'Kofi Owusu',
    constituencies: [
      {
        name: 'Asawase',
        code: 'ASW_ASE',
        centers: [
          { name: 'Asawase Community Park', code: 'ASH_AS01', voters: 780 },
          { name: 'Aboabo Post Office', code: 'ASH_AS02', voters: 690 },
          { name: 'Sawaba Primary School', code: 'ASH_AS03', voters: 590 },
        ],
      },
      {
        name: 'Bantama',
        code: 'BNT_AMA',
        centers: [
          { name: 'Bantama State Girls School', code: 'ASH_BN01', voters: 610 },
          { name: 'Amanfrom Community Center', code: 'ASH_BN02', voters: 540 },
          { name: 'Abrepo Junction School', code: 'ASH_BN03', voters: 670 },
        ],
      },
      {
        name: 'Suame',
        code: 'SME_KMS',
        centers: [
          { name: 'Suame Magazine Post Office', code: 'ASH_SM01', voters: 740 },
          { name: 'Tarkwa Maakro Primary', code: 'ASH_SM02', voters: 620 },
        ],
      },
      {
        name: 'Ejisu',
        code: 'EJS_ASH',
        centers: [
          { name: 'Ejisu Model School', code: 'ASH_EJ01', voters: 560 },
          { name: 'Krapah Presby Primary', code: 'ASH_EJ02', voters: 490 },
          { name: 'Besease M/A JHS', code: 'ASH_EJ03', voters: 510 },
        ],
      },
      {
        name: 'Oforikrom',
        code: 'OFR_KRM',
        centers: [
          { name: 'KNUST Primary School A', code: 'ASH_OF01', voters: 880 },
          { name: 'Ayigya Zongo Park', code: 'ASH_OF02', voters: 730 },
        ],
      },
      {
        name: 'Manhyia South',
        code: 'MHY_STH',
        centers: [
          { name: 'Abass Park Abbey’s Park', code: 'ASH_MS01', voters: 650 },
          { name: 'Asokore Mampong Palace', code: 'ASH_MS02', voters: 580 },
        ],
      },
    ],
  },
  {
    name: 'Western',
    code: 'WST',
    coordinator: 'Joseph Nelson',
    constituencies: [
      {
        name: 'Sekondi',
        code: 'SKD_WST',
        centers: [
          { name: 'Sekondi College Hall', code: 'WST_SK01', voters: 620 },
          { name: 'Gyandu Park Lawn', code: 'WST_SK02', voters: 540 },
        ],
      },
      {
        name: 'Essikado-Ketan',
        code: 'ESK_KTN',
        centers: [
          { name: 'Essikado Palace Square', code: 'WST_EK01', voters: 690 },
          { name: 'Ketan Methodist JHS', code: 'WST_EK02', voters: 580 },
        ],
      },
      {
        name: 'Effia',
        code: 'EFF_WST',
        centers: [
          { name: 'Effiakuma Police Station', code: 'WST_EF01', voters: 710 },
          { name: 'Anaji Community Center', code: 'WST_EF02', voters: 640 },
        ],
      },
      {
        name: 'Tarkwa-Nsuaem',
        code: 'TRK_NSM',
        centers: [
          { name: 'UMaT Basic School', code: 'WST_TN01', voters: 830 },
          { name: 'Nsuaem Market Square', code: 'WST_TN02', voters: 660 },
        ],
      },
    ],
  },
  {
    name: 'Central',
    code: 'CTR',
    coordinator: 'Ekow Panyin',
    constituencies: [
      {
        name: 'Cape Coast South',
        code: 'CPC_STH',
        centers: [
          { name: 'Cape Coast Town Hall', code: 'CTR_CS01', voters: 590 },
          { name: 'Bakaano Presby School', code: 'CTR_CS02', voters: 510 },
        ],
      },
      {
        name: 'Cape Coast North',
        code: 'CPC_NTH',
        centers: [
          { name: 'UCC Primary School', code: 'CTR_CN01', voters: 790 },
          { name: 'Abura Market Square', code: 'CTR_CN02', voters: 680 },
        ],
      },
      {
        name: 'Effutu',
        code: 'EFT_WNB',
        centers: [
          { name: 'Winneba Community Center', code: 'CTR_EF01', voters: 720 },
          { name: 'UEW South Campus JHS', code: 'CTR_EF02', voters: 650 },
        ],
      },
      {
        name: 'Awutu Senya East',
        code: 'AWT_EST',
        centers: [
          { name: 'Kasoa New Market Park', code: 'CTR_AS01', voters: 940 },
          { name: 'Opeikuma M/A School', code: 'CTR_AS02', voters: 810 },
        ],
      },
    ],
  },
  {
    name: 'Eastern',
    code: 'EST',
    coordinator: 'Mark-Oliver Kevor',
    constituencies: [
      {
        name: 'New Juaben South',
        code: 'NJB_STH',
        centers: [
          { name: 'Koforidua Jackson Park', code: 'EST_NJ01', voters: 770 },
          { name: 'Zongo Community School', code: 'EST_NJ02', voters: 630 },
        ],
      },
      {
        name: 'New Juaben North',
        code: 'NJB_NTH',
        centers: [
          { name: 'Effiduase Presby Primary', code: 'EST_NN01', voters: 590 },
          { name: 'Asokore Methodist JHS', code: 'EST_NN02', voters: 520 },
        ],
      },
      {
        name: 'Nsawam Adoagyiri',
        code: 'NSW_ADG',
        centers: [
          { name: 'Nsawam Presby JHS', code: 'EST_NA01', voters: 680 },
          { name: 'Adoagyiri Zongo School', code: 'EST_NA02', voters: 610 },
        ],
      },
      {
        name: 'Abuakwa South',
        code: 'ABK_STH',
        centers: [
          { name: 'Kibi State College', code: 'EST_AS01', voters: 540 },
          { name: 'Asiakwa Presby Primary', code: 'EST_AS02', voters: 480 },
        ],
      },
    ],
  },
  {
    name: 'Volta',
    code: 'VLT',
    coordinator: 'Mawutor Agbavitor',
    constituencies: [
      {
        name: 'Ho Central',
        code: 'HO_CTR',
        centers: [
          { name: 'Ho Dome EP Primary', code: 'VLT_HC01', voters: 710 },
          { name: 'Ho Kpodzi Basic School', code: 'VLT_HC02', voters: 640 },
        ],
      },
      {
        name: 'Ketu South',
        code: 'KTT_STH',
        centers: [
          { name: 'Aflao Border Customs Square', code: 'VLT_KS01', voters: 890 },
          { name: 'Denu Community Center', code: 'VLT_KS02', voters: 730 },
        ],
      },
      {
        name: 'Anlo',
        code: 'ANL_VLT',
        centers: [
          { name: 'Anloga Senior High School', code: 'VLT_AN01', voters: 580 },
          { name: 'Tegbi EP Primary', code: 'VLT_AN02', voters: 490 },
        ],
      },
      {
        name: 'Hohoe',
        code: 'HHE_VLT',
        centers: [
          { name: 'Hohoe E.P. Senior High', code: 'VLT_HH01', voters: 670 },
          { name: 'St. Francis College Lawn', code: 'VLT_HH02', voters: 610 },
        ],
      },
    ],
  },
  {
    name: 'Northern',
    code: 'NTH',
    coordinator: 'Ali Adolf',
    constituencies: [
      {
        name: 'Tamale South',
        code: 'TML_STH',
        centers: [
          { name: 'Lamashegu Primary School A', code: 'NTH_TS01', voters: 820 },
          { name: 'Vitting Senior High School', code: 'NTH_TS02', voters: 740 },
        ],
      },
      {
        name: 'Tamale Central',
        code: 'TML_CTR',
        centers: [
          { name: 'Tamale Jubilee Park', code: 'NTH_TC01', voters: 870 },
          { name: 'Aboabo Market Square', code: 'NTH_TC02', voters: 790 },
        ],
      },
      {
        name: 'Tamale North',
        code: 'TML_NTH',
        centers: [
          { name: 'Kalpohin Senior High School', code: 'NTH_TN01', voters: 690 },
          { name: 'Choggu Hilltop School', code: 'NTH_TN02', voters: 610 },
        ],
      },
      {
        name: 'Savelugu',
        code: 'SVL_GUA',
        centers: [
          { name: 'Savelugu Experimental JHS', code: 'NTH_SV01', voters: 630 },
          { name: 'Yoo Palace Square', code: 'NTH_SV02', voters: 570 },
        ],
      },
    ],
  },
  {
    name: 'Upper East',
    code: 'UEA',
    coordinator: 'Donatus Akamugri',
    constituencies: [
      {
        name: 'Bolgatanga Central',
        code: 'BLG_CTR',
        centers: [
          { name: 'Bolgatanga Girls Senior High', code: 'UEA_BC01', voters: 710 },
          { name: 'Zuarungu Market Lawn', code: 'UEA_BC02', voters: 620 },
        ],
      },
      {
        name: 'Bawku Central',
        code: 'BWK_CTR',
        centers: [
          { name: 'Bawku Senior High School', code: 'UEA_BK01', voters: 680 },
          { name: 'Bawku Community Park', code: 'UEA_BK02', voters: 590 },
        ],
      },
      {
        name: 'Navrongo Central',
        code: 'NVR_CTR',
        centers: [
          { name: 'Navrongo Secondary School', code: 'UEA_NV01', voters: 650 },
          { name: 'CK Tedam University Lawn', code: 'UEA_NV02', voters: 580 },
        ],
      },
    ],
  },
  {
    name: 'Upper West',
    code: 'UWE',
    coordinator: 'Nasir Sani',
    constituencies: [
      {
        name: 'Wa Central',
        code: 'WA_CTR',
        centers: [
          { name: 'Wa Senior High School', code: 'UWE_WC01', voters: 740 },
          { name: 'Kabanye Primary School', code: 'UWE_WC02', voters: 660 },
        ],
      },
      {
        name: 'Nadowli Kaleo',
        code: 'NDW_KLO',
        centers: [
          { name: 'Nadowli Model JHS', code: 'UWE_NK01', voters: 520 },
          { name: 'Kaleo Community School', code: 'UWE_NK02', voters: 470 },
        ],
      },
      {
        name: 'Jirapa',
        code: 'JRP_UWE',
        centers: [
          { name: 'Jirapa Senior High School', code: 'UWE_JR01', voters: 580 },
          { name: 'St. Joseph Hospital Lawn', code: 'UWE_JR02', voters: 510 },
        ],
      },
    ],
  },
  {
    name: 'Bono',
    code: 'BNO',
    coordinator: 'Kwame Anane',
    constituencies: [
      {
        name: 'Sunyani East',
        code: 'SYN_EST',
        centers: [
          { name: 'Sunyani Coronation Park', code: 'BNO_SE01', voters: 780 },
          { name: 'Akyeremade Primary School', code: 'BNO_SE02', voters: 640 },
        ],
      },
      {
        name: 'Sunyani West',
        code: 'SYN_WST',
        centers: [
          { name: 'Odumase Presby JHS', code: 'BNO_SW01', voters: 610 },
          { name: 'Fiapre Methodist Primary', code: 'BNO_SW02', voters: 530 },
        ],
      },
      {
        name: 'Berekum East',
        code: 'BRK_EST',
        centers: [
          { name: 'Berekum Training College', code: 'BNO_BE01', voters: 690 },
          { name: 'Kato Presby School', code: 'BNO_BE02', voters: 570 },
        ],
      },
    ],
  },
  {
    name: 'Bono East',
    code: 'BNE',
    coordinator: 'Unas Owusu',
    constituencies: [
      {
        name: 'Techiman South',
        code: 'TCH_STH',
        centers: [
          { name: 'Techiman Central Market Square', code: 'BNE_TS01', voters: 890 },
          { name: 'Ahenfi Palace Lawn', code: 'BNE_TS02', voters: 740 },
        ],
      },
      {
        name: 'Techiman North',
        code: 'TCH_NTH',
        centers: [
          { name: 'Tuobodom Senior High School', code: 'BNE_TN01', voters: 580 },
          { name: 'Offuman Community School', code: 'BNE_TN02', voters: 490 },
        ],
      },
      {
        name: 'Atebubu-Amantin',
        code: 'ATB_AMN',
        centers: [
          { name: 'Atebubu Senior High School', code: 'BNE_AA01', voters: 620 },
          { name: 'Amantin Market Park', code: 'BNE_AA02', voters: 550 },
        ],
      },
    ],
  },
  {
    name: 'Ahafo',
    code: 'AHF',
    coordinator: 'Charity Gardiner',
    constituencies: [
      {
        name: 'Asunafo South',
        code: 'ASN_STH',
        centers: [
          { name: 'Kukuom Agricultural JHS', code: 'AHF_AS01', voters: 560 },
          { name: 'Sankore Community Park', code: 'AHF_AS02', voters: 510 },
        ],
      },
      {
        name: 'Asutifi South',
        code: 'AST_STH',
        centers: [
          { name: 'Hwidiem Senior High School', code: 'AHF_AT01', voters: 590 },
          { name: 'Acherensua Presby Primary', code: 'AHF_AT02', voters: 520 },
        ],
      },
      {
        name: 'Tano South',
        code: 'TNO_STH',
        centers: [
          { name: 'Bechem Presby Senior High', code: 'AHF_TS01', voters: 630 },
          { name: 'Derma Community School', code: 'AHF_TS02', voters: 540 },
        ],
      },
    ],
  },
  {
    name: 'Oti',
    code: 'OTI',
    coordinator: 'John Gyapong',
    constituencies: [
      {
        name: 'Buem',
        code: 'BM_OTI',
        centers: [
          { name: 'Jasikan College of Education', code: 'OTI_BM01', voters: 570 },
          { name: 'Bodada Community School', code: 'OTI_BM02', voters: 480 },
        ],
      },
      {
        name: 'Krachi East',
        code: 'KRC_EST',
        centers: [
          { name: 'Dambai Teacher Training College', code: 'OTI_KE01', voters: 640 },
          { name: 'Dambai Lakeside Park', code: 'OTI_KE02', voters: 560 },
        ],
      },
      {
        name: 'Nkwanta South',
        code: 'NKW_STH',
        centers: [
          { name: 'Nkwanta Senior High School', code: 'OTI_NS01', voters: 610 },
          { name: 'Tutukpene Presby JHS', code: 'OTI_NS02', voters: 520 },
        ],
      },
    ],
  },
  {
    name: 'North East',
    code: 'NEA',
    coordinator: 'Ibrahim Tia',
    constituencies: [
      {
        name: 'Walewale',
        code: 'WLW_NEA',
        centers: [
          { name: 'Walewale Senior High School', code: 'NEA_WW01', voters: 720 },
          { name: 'Kparigu Community Park', code: 'NEA_WW02', voters: 610 },
        ],
      },
      {
        name: 'Nalerigu Gambaga',
        code: 'NLR_GMB',
        centers: [
          { name: 'Nalerigu College of Nursing', code: 'NEA_NG01', voters: 660 },
          { name: 'Gambaga Girls Senior High', code: 'NEA_NG02', voters: 580 },
        ],
      },
      {
        name: 'Bunkpurugu',
        code: 'BNK_PRG',
        centers: [
          { name: 'Bunkpurugu Senior High School', code: 'NEA_BP01', voters: 530 },
          { name: 'Nakpanduri Community School', code: 'NEA_BP02', voters: 470 },
        ],
      },
    ],
  },
  {
    name: 'Savannah',
    code: 'SVN',
    coordinator: 'Seidu Imoro',
    constituencies: [
      {
        name: 'Bole Bamboi',
        code: 'BOL_BMB',
        centers: [
          { name: 'Bole Senior High School', code: 'SVN_BB01', voters: 640 },
          { name: 'Bamboi Community Center', code: 'SVN_BB02', voters: 560 },
        ],
      },
      {
        name: 'Damongo',
        code: 'DMG_SVN',
        centers: [
          { name: 'Damongo Senior High School', code: 'SVN_DM01', voters: 610 },
          { name: 'Yabumwura Palace Square', code: 'SVN_DM02', voters: 530 },
        ],
      },
      {
        name: 'Salaga South',
        code: 'SLG_STH',
        centers: [
          { name: 'Salaga Senior High School', code: 'SVN_SS01', voters: 670 },
          { name: 'Kpembe Community School', code: 'SVN_SS02', voters: 580 },
        ],
      },
    ],
  },
  {
    name: 'Western North',
    code: 'WNO',
    coordinator: 'Michael Aidoo',
    constituencies: [
      {
        name: 'Sefwi Wiawso',
        code: 'SFW_WWS',
        centers: [
          { name: 'Sefwi Wiawso Senior High', code: 'WNO_SW01', voters: 710 },
          { name: 'Dwinase Market Square', code: 'WNO_SW02', voters: 630 },
        ],
      },
      {
        name: 'Bibiani Anhwiaso Bekwai',
        code: 'BBN_AHW',
        centers: [
          { name: 'Bibiani Senior High School', code: 'WNO_BA01', voters: 750 },
          { name: 'Bekwai Presby Primary', code: 'WNO_BA02', voters: 610 },
        ],
      },
      {
        name: 'Juaboso',
        code: 'JBS_WNO',
        centers: [
          { name: 'Juaboso Senior High School', code: 'WNO_JB01', voters: 590 },
          { name: 'Bodi Community Center', code: 'WNO_JB02', voters: 520 },
        ],
      },
    ],
  },
];

export async function POST() {
  try {
    let createdRegionsCount = 0;
    let createdConstituenciesCount = 0;
    let createdCentersCount = 0;

    for (const rData of COMPLETE_GHANA_ELECTORAL_DATA) {
      const region = await prisma.region.upsert({
        where: { name: rData.name },
        update: { code: rData.code },
        create: {
          name: rData.name,
          code: rData.code,
        },
      });
      createdRegionsCount++;

      for (const cData of rData.constituencies) {
        const constituency = await prisma.constituency.upsert({
          where: { code: cData.code },
          update: { name: cData.name, regionId: region.id },
          create: {
            name: cData.name,
            code: cData.code,
            regionId: region.id,
          },
        });
        createdConstituenciesCount++;

        if (cData.centers && cData.centers.length > 0) {
          for (const center of cData.centers) {
            await prisma.pollingStation.upsert({
              where: { code: center.code },
              update: { name: center.name, registeredVoters: center.voters, regionId: region.id, constituencyId: constituency.id },
              create: {
                name: center.name,
                code: center.code,
                registeredVoters: center.voters,
                regionId: region.id,
                constituencyId: constituency.id,
              },
            });
            createdCentersCount++;
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      regionsCount: createdRegionsCount,
      constituenciesCount: createdConstituenciesCount,
      centersCount: createdCentersCount,
      message: `Successfully seeded all ${createdRegionsCount} Ghana regions, ${createdConstituenciesCount} constituencies, and ${createdCentersCount} voting centers.`,
    });
  } catch (error: any) {
    console.error('Error seeding Ghana electoral data:', error);
    return NextResponse.json({ error: 'Failed to seed regions, constituencies, and centers' }, { status: 500 });
  }
}
