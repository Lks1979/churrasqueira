import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://ohtghbeqjzzxqduinfxi.supabase.co';
const supabaseKey = 'sb_publishable_hbNQ7nIL_XDo0jBqXZsvDQ_qfWjpV1p';

export const supabase = createClient(supabaseUrl, supabaseKey);
