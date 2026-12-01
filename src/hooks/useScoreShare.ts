import { useEffect, useState } from 'react';
import axiosInstance from '../lib/axios';

export interface ScoreShare {
  caShare: number;
  examShare: number;
}

export function useScoreShare() {
  const [scoreShare, setScoreShare] = useState<ScoreShare | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    axiosInstance.get<ScoreShare>('/SystemConfigurations/score-share')
      .then(({ data }) => {
        if (active) setScoreShare(data);
      })
      .catch(() => {
        if (active) setError('Could not load the school score settings. Please refresh and try again.');
      });
    return () => { active = false; };
  }, []);

  return { scoreShare, error };
}
